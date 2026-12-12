import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
const port=19382;
const child=spawn(process.execPath,['src/http.mjs'],{env:{...process.env,MCP_PORT:String(port),MCP_HOST:'127.0.0.1',MCP_AUTH_TOKEN:'test-only',MCP_ALLOW_WRITES:'false'},stdio:'inherit'});
const url='http://127.0.0.1:'+port;
const headers={Authorization:'Bearer test-only','Content-Type':'application/json',Accept:'application/json, text/event-stream'};
const call=(method,params={},id=1)=>fetch(url+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method,params,id})});
try {
  for(let i=0;i<100;i++){try{if((await fetch(url+'/healthz')).ok)break;}catch{} await sleep(50);}
  assert.equal((await fetch(url+'/mcp')).status,401);
  const init=await call('initialize',{protocolVersion:'2025-06-18',clientInfo:{name:'test',version:'1'},capabilities:{}});
  assert.equal(init.status,200);
  assert.equal((await init.json()).result.protocolVersion,'2025-06-18');
  headers['Mcp-Session-Id']=init.headers.get('mcp-session-id');
  assert.ok(headers['Mcp-Session-Id']);
  headers['MCP-Protocol-Version']='2025-06-18';
  const list=await (await call('tools/list')).json();
  assert.equal(list.result.tools.length,7);
  assert.equal((await (await call('tools/call',{name:'mm_add_to_cart',arguments:{}})).json()).error.code,-32602);
  assert.equal((await fetch(url+'/mcp',{method:'DELETE',headers})).status,204);
  assert.equal((await call('ping')).status,404);
} finally {child.kill();}
