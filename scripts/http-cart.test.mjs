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
let mutations = 0;
let reads = 0;
globalThis.fetch = async (url, init) => {
  if (String(url) !== "https://online.mmvietnam.com/graphql") throw Error("unexpected upstream");
  const {query} = JSON.parse(init.body);
  if (query.includes("addProductsToCart")) {
    mutations++;
    if (mutations !== 1) throw Error("duplicate mutation");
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
const child = spawn(process.execPath, ["--import", fixture, "src/http.mjs"], {
  env: {...process.env, MCP_PORT:String(port), MCP_HOST:"127.0.0.1", MCP_AUTH_TOKEN:"test-only", MCP_ALLOW_WRITES:"true", MCP_MODE:"account", MM_AUTH_FILE:auth}, stdio:"inherit",
});
const url = "http://127.0.0.1:" + port;
const headers = {Authorization:"Bearer test-only","Content-Type":"application/json",Accept:"application/json, text/event-stream"};
let id = 0;
const call = (method, params={}) => fetch(url+"/mcp",{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:++id,method,params})});
try {
  let ready = false;
  for(let i=0;i<100;i++){try{if((await fetch(url+"/healthz")).ok){ready=true;break;}}catch{} await sleep(50);}
  assert.ok(ready);
  const init=await call("initialize",{protocolVersion:"2025-06-18",clientInfo:{name:"fixture",version:"1"},capabilities:{}});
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
  console.log("PASS HTTP cart outcome and duplicate intent");
} finally {
  child.kill();
  await new Promise(resolve => { if (child.exitCode !== null || child.signalCode !== null) resolve(); else child.once("exit",resolve); });
  await rm(dir,{recursive:true,force:true});
}
