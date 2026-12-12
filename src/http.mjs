import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { createAccount } from './account.mjs';
import { setup } from '../scripts/auth-setup.mjs';
import { dispatch } from './server.mjs';
const token = process.env.MCP_AUTH_TOKEN;
if (!token) throw new Error('MCP_AUTH_TOKEN required');
const digest = s => createHash('sha256').update(s).digest();
const expected = digest('Bearer ' + token);
const sessions = new Map();
const versions = ['2025-03-26','2025-06-18','2025-11-25'];
const ttl = 3600000;
let busy = false;
const account = createAccount();
const browse = process.env.MCP_MODE === 'browse';
const setupToken = process.env.MCP_SETUP_TOKEN;
let lastLogin = 0;
const authStatus = async () => {
  const result = await account.callTool('mm_auth_status',{});
  if (!result.isError) {
    process.env.MM_STORE_CODE = JSON.parse(result.content[0].text).store_code;
    return 'ready';
  }
  return result.content[0].text.startsWith('REQUIRES_LOGIN') ? 'login' : 'unknown';
};
const page = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>MM MCP setup</title><style>body{font:16px system-ui;max-width:420px;margin:60px auto;padding:20px}input,button{box-sizing:border-box;width:100%;padding:12px;margin:8px 0}</style><h1>MM MCP setup</h1><form method="post" action="/setup/login"><label>Email<input name="email" type="email" required autocomplete="username"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><label>Store code<input name="store" pattern="b2c_[0-9]{1,8}_vi" required></label><label>Setup token<input name="setupToken" type="password" required autocomplete="off"></label><button>Sign in</button></form><p>Password is not stored.</p></html>';
const server = createServer(async (req,res) => {
  const send = (status, body) => {
    res.writeHead(status, {'Cache-Control':'no-store', ...(body === undefined ? {} : {'Content-Type':'application/json'})});
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  try {
    if (req.url === '/healthz' && req.method === 'GET') return send(200,{ok:true});
    if (req.url === '/readyz' && req.method === 'GET') {
      const ready = browse ? /^b2c_\d{1,8}_vi$/.test(process.env.MM_STORE_CODE || '') : await authStatus() === 'ready';
      return send(ready ? 200 : 503,{ready});
    }
    if (req.url === '/setup' || req.url === '/setup/login') {
      if (browse || !setupToken) return send(404);
      if (busy) return send(503);
      busy=true;
      try {
        if (await authStatus() !== 'login') return send(404);
        if (req.url === '/setup' && req.method === 'GET') {
          res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'});
          return res.end(page);
        }
        if (req.url !== '/setup/login' || req.method !== 'POST') return send(405);
        if (!process.env.MCP_SETUP_ORIGIN || req.headers.origin !== process.env.MCP_SETUP_ORIGIN) return send(403);
        if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) return send(415);
        let size=0; const chunks=[];
        for await (const chunk of req) { size+=chunk.length; if(size>16384)return send(413); chunks.push(chunk); }
        const form=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        if (!timingSafeEqual(digest(form.get('setupToken') || ''),digest(setupToken))) return send(403);
        if (Date.now()-lastLogin<30000) return send(429);
        lastLogin=Date.now();
        try {
          await setup(JSON.stringify({email:form.get('email'),password:form.get('password'),store:form.get('store')}));
          await authStatus();
          return send(200,{status:'AUTH_SAVED'});
        } catch { return send(400,{status:'SETUP_FAILED'}); }
      } finally {busy=false;}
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
    if (req.method === 'DELETE') { if (!state) return send(400); sessions.delete(sid); return send(204); }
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
    const init = msg.method === 'initialize' && !sid;
    if (!state && !init) return send(400);
    if (state && req.headers['mcp-protocol-version'] && req.headers['mcp-protocol-version'] !== state.protocolVersion) return send(400);
    if (init) {
      if (sessions.size >= 128) return send(503);
      state={initialized:false,browse,readOnly:browse || process.env.MCP_ALLOW_WRITES !== 'true',protocolVersion:versions.includes(msg.params?.protocolVersion)?msg.params.protocolVersion:versions[1],touched:Date.now()};
    }
    if (busy) { res.setHeader('Retry-After','1'); return send(503); }
    busy=true;
    try {
      if (msg.method === 'tools/call' && !browse && ['mm_search_products','mm_get_product'].includes(msg.params?.name)) {
        if (await authStatus() !== 'ready') return send(503);
      }
      const reply=await dispatch(state,raw);
      state.touched=Date.now();
      if (init && state.initialized && reply?.result) {
        const id=randomUUID(); sessions.set(id,state); res.setHeader('Mcp-Session-Id',id);
      }
      return send(reply ? 200 : 202,reply ?? undefined);
    } finally { busy=false; }
  } catch { if (!res.headersSent) send(500); else res.end(); }
});
server.requestTimeout=120000;
server.listen(Number(process.env.MCP_PORT || 3000),process.env.MCP_HOST || '127.0.0.1');
