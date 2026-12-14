#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
export COMPOSE_PROJECT_NAME="mm-acceptance-$$"
cp compose.example.yml "$work/compose.yml"
cd "$work"
compose() { docker compose -f compose.yml -f acceptance.yml "$@"; }
trap 'compose down -v --remove-orphans; rm -rf "$work"' EXIT
cat > acceptance.yml <<'YAML'
services:
  mm-mcp:
    image: mm-mcp:acceptance
    ports: !reset []
    network_mode: none
YAML
printf '%s\n' MCP_MODE=browse MCP_AUTH_TOKEN=synthetic-token MM_STORE_CODE=b2c_70010_vi > .env
compose up -d --pull never
exercise() {
  compose exec -T mm-mcp node --input-type=module - "$1" <<'JS'
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
const base='http://127.0.0.1:3000';
for(let i=0; i<50; i++) {
  if(await fetch(base+'/healthz').then(r=>r.ok).catch(()=>false)) break;
  await sleep(100);
}
assert.equal((await fetch(base+'/readyz')).status,Number(process.argv[2]));
assert.equal((await fetch(base+'/setup')).status,404);
assert.equal((await fetch(base+'/mcp')).status,401);
const headers={Authorization:'Bearer synthetic-token','Content-Type':'application/json',Accept:'application/json, text/event-stream'};
async function rpc(method, params={}) {
  const r=await fetch(base+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
  assert.equal(r.status,200);
  const session=r.headers.get('Mcp-Session-Id');
  if(session) headers['Mcp-Session-Id']=session;
  return (await r.json()).result;
}
await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'release-acceptance',version:'1'}});
assert.ok(headers['Mcp-Session-Id']);
headers['MCP-Protocol-Version']='2025-06-18';
assert.deepEqual((await rpc('tools/list')).tools.map(t=>t.name).sort(),['mm_get_product','mm_search_products']);
if (process.argv[2] === '200') {
  const durations=[];
  for (let round=0; round<25; round++) {
    await Promise.all(Array.from({length:4},async()=>{
      const start=performance.now();
      assert.equal((await rpc('tools/list')).tools.length,2);
      durations.push(performance.now()-start);
    }));
  }
  durations.sort((a,b)=>a-b);
  console.log(JSON.stringify({workload:'tools/list',requests:100,concurrency:4,p50_ms:durations[49],p95_ms:durations[94],max_ms:durations[99]}));
  const {readFileSync}=await import('node:fs');
  console.log(JSON.stringify({container_peak_bytes:Number(readFileSync('/sys/fs/cgroup/memory.peak','utf8').trim()),includes_probe:true}));
}
JS
}
exercise 200
printf '%s\n' MCP_MODE=browse MCP_AUTH_TOKEN=synthetic-token MM_STORE_CODE=invalid > .env
compose up -d --force-recreate --pull never
exercise 503
printf '%s\n' MCP_MODE=browse MCP_AUTH_TOKEN=synthetic-token MM_STORE_CODE=b2c_70010_vi > .env
compose up -d --force-recreate --pull never
exercise 200
printf '%s\n' 'Native browse deployment, protocol discovery, and configuration recovery passed.'
