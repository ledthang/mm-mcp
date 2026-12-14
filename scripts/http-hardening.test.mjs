// Synthetic upstream, real HTTP sessions: cache identity, coalescing and concurrency.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
const dir=await mkdtemp(join(tmpdir(),'mm-http-hardening-'));
const auth=join(dir,'auth.json'), fixture=join(dir,'fixture.mjs'), counter=join(dir,'proof-count'), gate=join(dir,'write-gate');
const writeAuth=token=>writeFile(auth,JSON.stringify({authorization:'Bearer '+token,store:'b2c_123_vi'}),{mode:0o600});
await writeAuth('eyFAKEtoken-one');
await writeFile(counter,'0');
await writeFile(fixture,`
import {writeFile,readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
let proofs=0, reads=0;
globalThis.fetch=async(url,init)=>{
  const query=init.body ? JSON.parse(init.body).query : new URL(url).searchParams.get('query');
  if(query?.includes('MMReadProof')){
    await writeFile(process.env.FIXTURE_COUNTER,String(++proofs));
    await sleep(100);
    return new Response(JSON.stringify({data:{customer:{__typename:'Customer'},storeConfig:{store_code:'b2c_123_vi',store_name:'Fake'}}}));
  }
  if(query?.includes('addProductsToCart')){
    await writeFile(process.env.FIXTURE_GATE,'entered');
    for(let i=0;i<200;i++){if((await readFile(process.env.FIXTURE_GATE,'utf8'))==='release')break;await sleep(10);}
    return new Response(JSON.stringify({data:{addProductsToCart:{cart:{items:[]},user_errors:[]}}}));
  }
  if(query?.includes('customerCart')){
    reads++;
    const items=reads===1?[]:[{uid:'u1',quantity:1,product:{sku:'SKU_A',name:'Fake'},prices:{price:{currency:'VND',value:100},row_total:{currency:'VND',value:100}}}];
    return new Response(JSON.stringify({data:{customerCart:{id:'fake-cart',total_quantity:items.length,items,prices:{grand_total:{currency:'VND',value:items.length*100}}}}}));
  }
  throw Error('unexpected fixture query');
};
`);
const port=19384;
const child=spawn(process.execPath,['--import',fixture,'src/http.mjs'],{env:{...process.env,MCP_PORT:String(port),MCP_HOST:'127.0.0.1',MCP_AUTH_TOKEN:'test-only',MCP_ALLOW_WRITES:'true',MCP_MODE:'account',MM_AUTH_FILE:auth,FIXTURE_COUNTER:counter,FIXTURE_GATE:gate},stdio:'inherit'});
const url='http://127.0.0.1:'+port;
const headers={Authorization:'Bearer test-only','Content-Type':'application/json',Accept:'application/json, text/event-stream'};
let id=0;
const call=(h,method,params={})=>fetch(url+'/mcp',{method:'POST',headers:h,body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})});
const init=async()=>{
  const res=await call(headers,'initialize',{protocolVersion:'2025-06-18',clientInfo:{name:'fixture',version:'1'},capabilities:{}});
  assert.equal(res.status,200);
  return {...headers,'Mcp-Session-Id':res.headers.get('mcp-session-id'),'MCP-Protocol-Version':'2025-06-18'};
};
try {
  let ready=false;
  for(let i=0;i<100;i++){try{if((await fetch(url+'/healthz')).ok){ready=true;break;}}catch{}await sleep(50);}
  assert.ok(ready);
  const probes=await Promise.all(Array.from({length:6},()=>fetch(url+'/readyz')));
  assert.ok(probes.every(r=>r.status===200));
  assert.equal(await readFile(counter,'utf8'),'1');
  assert.equal((await fetch(url+'/readyz')).status,200);
  assert.equal(await readFile(counter,'utf8'),'1');
  await writeAuth('eyFAKEtoken-two');
  assert.equal((await fetch(url+'/readyz')).status,200);
  assert.equal(await readFile(counter,'utf8'),'2');
  const a=await init(), b=await init();
  const pending=call(a,'tools/call',{name:'mm_add_to_cart',arguments:{sku:'SKU_A',quantity:1,confirm:true}});
  let entered=false;
  for(let i=0;i<100;i++){try{if((await readFile(gate,'utf8'))==='entered'){entered=true;break;}}catch{}await sleep(10);}
  assert.ok(entered);
  assert.equal((await call(b,'ping')).status,200);
  assert.equal((await call(b,'tools/list')).status,200);
  const blocked=await call(b,'tools/call',{name:'mm_add_to_cart',arguments:{sku:'SKU_B',quantity:1,confirm:true}});
  assert.equal(blocked.status,503);
  assert.equal(blocked.headers.get('retry-after'),'1');
  const read=await call(b,'tools/call',{name:'mm_auth_status',arguments:{}});
  assert.equal(read.status,200);
  assert.equal(JSON.parse((await read.json()).result.content[0].text).authenticated,true);
  await writeFile(gate,'release');
  const result=await pending;
  assert.equal(result.status,200);
  assert.equal(JSON.parse((await result.json()).result.content[0].text).verdict,'applied');
  await rm(auth);
  assert.equal((await fetch(url+'/readyz')).status,503);
  console.log('PASS HTTP proof cache, credential rotation, concurrent reads and write exclusion');
}finally{
  child.kill();
  await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)resolve();else child.once('exit',resolve);});
  await rm(dir,{recursive:true,force:true});
}
