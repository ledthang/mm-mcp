import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { dispatch } from './server.mjs';
const token = process.env.MCP_AUTH_TOKEN;
if (!token) throw new Error('MCP_AUTH_TOKEN required');
const digest = s => createHash('sha256').update(s).digest();
const expected = digest('Bearer ' + token);
const sessions = new Map();
const versions = ['2025-03-26','2025-06-18','2025-11-25'];
const ttl = 3600000;
let busy = false;
const server = createServer(async (req,res) => {
  const send = (status, body) => {
    res.writeHead(status, {'Cache-Control':'no-store', ...(body === undefined ? {} : {'Content-Type':'application/json'})});
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  try {
    if (req.url === '/healthz' && req.method === 'GET') return send(200,{ok:true});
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
      state={initialized:false,readOnly:process.env.MCP_ALLOW_WRITES !== 'true',protocolVersion:versions.includes(msg.params?.protocolVersion)?msg.params.protocolVersion:versions[1],touched:Date.now()};
    }
    if (busy) { res.setHeader('Retry-After','1'); return send(503); }
    busy=true;
    try {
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
