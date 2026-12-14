import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { createAccount } from './account.mjs';
import { createCatalog } from './catalog.mjs';
import { setup } from '../scripts/auth-setup.mjs';
import { dispatch } from './server.mjs';
const token = process.env.MCP_AUTH_TOKEN;
if (!token) throw new Error('MCP_AUTH_TOKEN required');
const digest = s => createHash('sha256').update(s).digest();
const expected = digest('Bearer ' + token);
const sessions = new Map();
const versions = ['2025-03-26','2025-06-18','2025-11-25'];
const ttl = 3600000;
const MAX_ACTIVE_TOOLS = 8;
let activeTools = 0;
let writeBusy = false;
let setupBusy = false;
const writes = new Set(['mm_add_to_cart','mm_update_cart_item','mm_remove_cart_item']);
const account = createAccount();
const browse = process.env.MCP_MODE === 'browse';
const setupToken = process.env.MCP_SETUP_TOKEN;
let lastLogin = 0;
// Short positive proof cache, keyed by the exact credential digest. Each lookup
// revalidates the local auth file; negative results are not cached.
const PROOF_TTL_MS = 15000;
let cachedProof = null;
let pendingProof = null;
let proofGeneration = 0;
const clearProof = () => { proofGeneration++; cachedProof = null; pendingProof = null; };
const credentialKey = auth => digest(JSON.stringify([auth.store, auth.authorization])).toString('hex');
const authStatus = async ({ fresh = false } = {}) => {
  let auth;
  try { auth = await account.loadAuth(); }
  catch (e) { clearProof(); return { status: e?.code === 'REQUIRES_LOGIN' ? 'login' : 'unknown' }; }
  const key = credentialKey(auth);
  if (!fresh && cachedProof?.key === key && performance.now() < cachedProof.expires)
    return cachedProof.value;
  if (!fresh && pendingProof?.key === key) return pendingProof.promise;
  const generation = proofGeneration;
  const task = (async () => {
    try {
      const sc = await account.verifyAuth(auth);
      // A credential replacement during proof cannot authorize a later catalog call.
      const current = await account.loadAuth();
      if (credentialKey(current) !== key || generation !== proofGeneration) return { status: 'unknown' };
      const value = { status: 'ready', store: sc.store_code };
      cachedProof = { key, value, expires: performance.now() + PROOF_TTL_MS };
      return value;
    } catch (e) {
      if (generation === proofGeneration && cachedProof?.key === key) cachedProof = null;
      return { status: e?.code === 'REQUIRES_LOGIN' ? 'login' : 'unknown' };
    }
  })();
  pendingProof = { key, promise: task };
  try { return await task; }
  finally { if (pendingProof?.promise === task) pendingProof = null; }
};
const setupMessages = new Map([
  ['ORIGIN_REJECTED', 'Open setup at the exact URL origin configured by your administrator.'],
  ['SETUP_TOKEN_REJECTED', 'Check the setup token. It is not the MCP access token.'],
  ['INVALID_INPUT', 'Check the email, password, and optional store code.'],
  ['CONFIG_UNVERIFIED', 'MM login configuration could not be verified. Try again later.'],
  ['CHALLENGE_REQUIRED', 'MM requires a verification challenge. Setup cannot complete it here.'],
  ['LOGIN_REJECTED', 'MM sign-in failed. Check your credentials or try again later.'],
  ['PROOF_FAILED', 'Could not verify the MM account and store. Check the store override or try again later.'],
  ['STORAGE_UNSAFE', 'Ask your administrator to check credential storage permissions.'],
  ['STORAGE_FAILED', 'Ask your administrator to check credential storage.'],
]);
const setupResult = status => ({status, message:setupMessages.get(status) ?? 'Setup failed. Try again later or contact your administrator.'});
const page = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>MM MCP setup</title><style>body{font:16px system-ui;max-width:420px;margin:60px auto;padding:20px}input,button{box-sizing:border-box;width:100%;padding:12px;margin:8px 0}</style><h1>MM MCP setup</h1><form method="post" action="/setup/login"><label>Email<input name="email" type="email" required autocomplete="username"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><label>Setup token<input name="setupToken" type="password" required autocomplete="off"></label><details><summary>Advanced options</summary><label>Store code override<input name="store" pattern="b2c_[0-9]{1,8}_vi" aria-describedby="store-help"></label><p id="store-help">Leave blank to use the store returned by MM after sign-in.</p></details><button>Sign in</button></form><p>Password is not stored.</p></html>';
const server = createServer(async (req,res) => {
  const send = (status, body) => {
    res.writeHead(status, {'Cache-Control':'no-store', ...(body === undefined ? {} : {'Content-Type':'application/json'})});
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  try {
    if (req.url === '/healthz' && req.method === 'GET') return send(200,{ok:true});
    if (req.url === '/readyz' && req.method === 'GET') {
      const ready = browse ? /^b2c_\d{1,8}_vi$/.test(process.env.MM_STORE_CODE || '') : !setupBusy && (await authStatus()).status === 'ready';
      return send(ready ? 200 : 503,{ready});
    }
    if (req.url === '/setup' || req.url === '/setup/login') {
      if (browse || !setupToken) return send(404);
      const get = req.url === '/setup' && req.method === 'GET';
      const post = req.url === '/setup/login' && req.method === 'POST';
      if (!get && !post) return send(405);
      // Reject cross-origin and malformed requests before any upstream verification.
      if (post && (!process.env.MCP_SETUP_ORIGIN || req.headers.origin !== process.env.MCP_SETUP_ORIGIN))
        return send(403,setupResult('ORIGIN_REJECTED'));
      if (post && !/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || ''))
        return send(415,{status:'UNSUPPORTED_CONTENT_TYPE'});
      let form;
      if (post) {
        let size=0; const chunks=[];
        for await (const chunk of req) { size+=chunk.length; if(size>16384)return send(413); chunks.push(chunk); }
        form=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        if (!timingSafeEqual(digest(form.get('setupToken') || ''),digest(setupToken)))
          return send(403,setupResult('SETUP_TOKEN_REJECTED'));
        if (Date.now()-lastLogin<30000) return send(429,{status:'SETUP_RATE_LIMITED'});
      }
      if (setupBusy || (post && activeTools)) { res.setHeader('Retry-After','1'); return send(503,{status:'BUSY'}); }
      if (post) { setupBusy=true; clearProof(); }
      try {
        const status = await authStatus({fresh:post});
        if (status.status !== 'login') return send(status.status === 'ready' ? 404 : 503,{status:status.status === 'ready' ? 'ALREADY_CONFIGURED' : 'AUTH_PROOF_UNAVAILABLE'});
        if (get) {
          res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",'Referrer-Policy':'same-origin'});
          return res.end(page);
        }
        lastLogin=Date.now();
        try {
          await setup(JSON.stringify({email:form.get('email'),password:form.get('password'),store:form.get('store') || undefined}));
          clearProof();
          const verified = await authStatus({fresh:true});
          return send(200,{status:'AUTH_SAVED',ready:verified.status === 'ready'});
        } catch (e) { return send(400,setupResult(setupMessages.has(e?.message)?e.message:'SETUP_FAILED')); }
      } finally {if(post) setupBusy=false;}
    }
    if (req.url !== '/mcp') return send(404);
    if (req.headers.origin && req.headers.origin !== process.env.MCP_ALLOWED_ORIGIN) return send(403);
    if (!timingSafeEqual(digest(req.headers.authorization || ''),expected)) {
      res.setHeader('WWW-Authenticate','Bearer'); return send(401);
    }
    if (!['POST','DELETE','GET'].includes(req.method)) return send(405);
    if (req.method === 'GET') { res.setHeader('Allow','POST, DELETE'); return send(405); }
    for (const [id,s] of sessions) if (Date.now()-s.touched > ttl) sessions.delete(id);
    const sid = req.headers['mcp-session-id'];
    let state = sessions.get(sid);
    if (sid && !state) return send(404);
    if (req.method === 'DELETE') {
      if (!state) return send(400);
      if (req.headers['mcp-protocol-version'] && req.headers['mcp-protocol-version'] !== state.protocolVersion) return send(400);
      sessions.delete(sid); return send(204);
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return send(415);
    const accept = req.headers.accept || '';
    if (!accept.includes('application/json') || !accept.includes('text/event-stream')) return send(406);
    let size=0; const chunks=[];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 65536) { send(413); return; }
      chunks.push(chunk);
    }
    let msg, raw;
    try { raw = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)); msg=JSON.parse(raw); }
    catch { return send(400,{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}); }
    if (!msg || Array.isArray(msg) || typeof msg !== 'object') return send(400);
    // A session may have been deleted while this request body was being received.
    if (sid && sessions.get(sid) !== state) return send(404);
    const init = msg.method === 'initialize' && !sid;
    if (!state && !init) return send(400);
    if (state && req.headers['mcp-protocol-version'] && req.headers['mcp-protocol-version'] !== state.protocolVersion) return send(400);
    if (init) {
      if (sessions.size >= 128) return send(503);
      state={initialized:false,browse,readOnly:browse || process.env.MCP_ALLOW_WRITES !== 'true',protocolVersion:versions.includes(msg.params?.protocolVersion)?msg.params.protocolVersion:versions[1],touched:Date.now()};
    }
    // Metadata/ping/session traffic never waits behind a cart poll. Only actual
    // tools consume slots; one write at a time across all HTTP sessions.
    const tool = msg.jsonrpc === '2.0' && 'id' in msg && msg.method === 'tools/call';
    const write = tool && writes.has(msg.params?.name) && !state.readOnly;
    if (tool && (setupBusy || activeTools >= MAX_ACTIVE_TOOLS || (write && writeBusy))) {
      res.setHeader('Retry-After','1'); return send(503,{status:'BUSY'});
    }
    if (tool) activeTools++;
    if (write) writeBusy=true;
    try {
      const catalogForCall = browse ? undefined : async () => {
        const auth = await authStatus();
        if (auth.status !== 'ready') return { callTool: async () => ({
          isError:true, content:[{type:'text',text:auth.status === 'login' ? 'REQUIRES_LOGIN' : 'AUTH_PROOF_UNAVAILABLE'}],
        }) };
        // Catalog remains guest-priced, but its store is a per-call immutable value.
        return createCatalog({env:{MM_STORE_CODE:auth.store}});
      };
      const reply=await dispatch(state,raw,{catalogForCall});
      state.touched=Date.now();
      if (init && state.initialized && reply?.result) {
        if (sessions.size >= 128) return send(503,{status:'SESSION_LIMIT'});
        const id=randomUUID(); sessions.set(id,state); res.setHeader('Mcp-Session-Id',id);
      }
      return send(reply ? 200 : 202,reply ?? undefined);
    } finally {
      if (write) writeBusy=false;
      if (tool) activeTools--;
    }
  } catch { if (!res.headersSent) send(500); else res.end(); }
});
server.requestTimeout=120000;
server.listen(Number(process.env.MCP_PORT || 3000),process.env.MCP_HOST || '127.0.0.1');
