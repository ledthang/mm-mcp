// Real HTTP JSON-RPC transport; child-only fetch fixture, no external network.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
const dir = await mkdtemp(join(tmpdir(), "mm-http-cart-"));
const auth = join(dir, "auth.json");
const fixture = join(dir, "fixture.mjs");
await chmod(dir, 0o700);
await writeFile(auth, JSON.stringify({ authorization: "Bearer eyFAKEtoken-not-real", store: "b2c_123_vi" }), { mode: 0o600 });
await writeFile(fixture, `
const mutations = new Set();
let reads = 0;
globalThis.fetch = async (url, init) => {
  if (String(url) !== "https://online.mmvietnam.com/graphql") throw Error("unexpected upstream");
  const {query, variables} = JSON.parse(init.body);
  if (query.includes("addProductsToCart")) {
    const key = JSON.stringify(variables);
    if (mutations.has(key)) throw Error("duplicate mutation");
    mutations.add(key);
    if (key.includes("SKU_TIMEOUT")) throw Error("synthetic lost mutation response");
    return new Response(JSON.stringify({ data: { addProductsToCart: { cart: { items: [] }, user_errors: [] } } }));
  }
  if (query.includes("customerCart")) {
    reads++;
    // Unrelated concurrent change: outcome cannot be called applied; no extra polling.
    const items = reads === 1 ? [] : [{uid:"other",quantity:1,product:{sku:"OTHER",name:"Other"},prices:{price:{currency:"VND",value:100},row_total:{currency:"VND",value:100}}}];
    return new Response(JSON.stringify({data:{customerCart:{id:"fake-cart",total_quantity:items.length,items,prices:{grand_total:{currency:"VND",value:items.length*100}}}}}));
  }
  throw Error("unexpected query");
};
`);
const port = 19383;
const start = writes => spawn(process.execPath, ["--import", fixture, "src/http.mjs"], {
  env: {...process.env, MCP_PORT:String(port), MCP_HOST:"127.0.0.1", MCP_AUTH_TOKEN:"test-only", MCP_ALLOW_WRITES:writes, MCP_MODE:"account", MM_AUTH_FILE:auth}, stdio:"inherit",
});
let child = start("true");
const stop = () => new Promise(resolve => {
  if (child.exitCode !== null || child.signalCode !== null) return resolve();
  child.once("exit",resolve);
  child.kill();
});
const url = "http://127.0.0.1:" + port;
const headers = {Authorization:"Bearer test-only","Content-Type":"application/json",Accept:"application/json, text/event-stream"};
let id = 0;
const call = (method, params={}) => fetch(url+"/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:++id,method,params})});
async function waitHealthy() {
  let ready = false;
  for(let i=0;i<100;i++){try{if((await fetch(url+"/healthz")).ok){ready=true;break;}}catch{} await sleep(50);}
  assert.ok(ready);
}
const initialize = () => call("initialize",{protocolVersion:"2025-06-18",clientInfo:{name:"fixture",version:"1"},capabilities:{}});
try {
  await waitHealthy();
  const init=await initialize();
  assert.equal(init.status,200);
  headers["Mcp-Session-Id"]=init.headers.get("mcp-session-id");
  assert.ok(headers["Mcp-Session-Id"]);
  headers["MCP-Protocol-Version"]="2025-06-18";
  const list=await (await call("tools/list")).json();
  assert.equal(list.result.tools.length,10);
  const invoke=async args=>{
    const response=await call("tools/call",{name:"mm_add_to_cart",arguments:args});
    assert.equal(response.status,200);
    const frame=await response.json();
    assert.equal(frame.error,undefined);
    return frame.result;
  };
  const invalid=await invoke({sku:"SKU_A",quantity:1});
  assert.equal(invalid.isError,true);
  const result=await invoke({sku:"SKU_A",quantity:1,confirm:true});
  assert.notEqual(result.isError,true);
  const report=JSON.parse(result.content[0].text);
  assert.equal(report.verdict,"unknown");
  assert.equal(report.dispatched,true);
  assert.equal(report.mutation_count,1);
  assert.equal(report.concurrent_line_change,true);
  const duplicate=await invoke({sku:"SKU_A",quantity:1,confirm:true});
  assert.notEqual(duplicate.isError,true);
  const replay=JSON.parse(duplicate.content[0].text);
  assert.equal(replay.dispatched,false);
  assert.equal(replay.mutation_count,0);
  assert.equal(replay.duplicate_intent,true);
  const timeout = JSON.parse((await invoke({sku:"SKU_TIMEOUT",quantity:1,confirm:true})).content[0].text);
  assert.equal(timeout.verdict,"unknown");
  assert.equal(timeout.mutation_count,1);
  const suppressed = JSON.parse((await invoke({sku:"SKU_TIMEOUT",quantity:1,confirm:true})).content[0].text);
  assert.equal(suppressed.duplicate_intent,true);
  assert.equal(suppressed.mutation_count,0);

  await stop();
  child = start("false");
  await waitHealthy();
  assert.equal((await call("tools/list")).status,404);
  delete headers["Mcp-Session-Id"];
  const refreshed = await initialize();
  assert.equal(refreshed.status,200);
  headers["Mcp-Session-Id"] = refreshed.headers.get("mcp-session-id");
  const tools = (await (await call("tools/list")).json()).result.tools;
  assert.deepEqual(tools,list.result.tools.filter(tool=>!/^mm_(add_to|update|remove)/.test(tool.name)));
  assert.equal(tools.length,7);
  console.log("PASS HTTP cart ambiguity and schema rediscovery after restart");
} finally {
  await stop();
  await rm(dir,{recursive:true,force:true});
}
