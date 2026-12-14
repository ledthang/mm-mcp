import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const { chromium } = createRequire(process.env.MM_BROWSER_DEPS)('playwright');
const dir = await mkdtemp(join(tmpdir(), 'mm-setup-browser-'));
const origin = 'http://127.0.0.1:19386';
// Mock fetch only in the server child. Unexpected network calls fail closed.
const mock = `globalThis.fetch = async (url, {body, headers}) => {
  const endpoint = new URL(url);
  if (endpoint.origin + endpoint.pathname !== 'https://online.mmvietnam.com/graphql') throw Error('Unexpected upstream');
  const {query, variables} = body ? JSON.parse(body) : {query:endpoint.searchParams.get('query')};
  const store = 'b2c_70010_vi';
  let data;
  if (query.includes('recaptchaV3Config')) data = {recaptchaV3Config:{website_key:'',forms:[]}};
  else if (query.startsWith('mutation SignIn') && variables.password === 'synthetic-password') {
    data = {generateCustomerTokenV2:{token:'synthetic-bearer',location_user:{store_view_code:store}}};
  } else if (query.includes('storeConfig') && (headers.Authorization ?? headers.authorization) === 'Bearer synthetic-bearer' && (headers.Store ?? headers.store) === store) {
    data = {customer:{__typename:'Customer',addressesV2:{total_count:0,total_pages:0,addresses:[]}},storeConfig:{store_code:store,store_name:'Test store'}};
  } else return new Response('unexpected upstream response', {status:401});
  return Response.json({data});
};`;
const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(mock)}`, 'src/http.mjs'], {env:{...process.env,
  MCP_PORT:'19386', MCP_HOST:'127.0.0.1', MCP_MODE:'account', MCP_AUTH_TOKEN:'synthetic-mcp-token',
  MCP_SETUP_TOKEN:'synthetic-setup-token', MCP_SETUP_ORIGIN:origin, MM_AUTH_FILE:join(dir,'auth.json'),
}, stdio:'inherit'});
let browser;
try {
  for (let attempt=0; attempt<100; attempt++) {
    if (await fetch(origin+'/healthz').then(r=>r.ok).catch(()=>false)) break;
    await sleep(50);
  }
  assert.equal((await fetch(origin+'/readyz')).status,503);
  browser = await chromium.launch();
  const page = await browser.newPage();
  for (const token of ['wrong-token','synthetic-setup-token']) {
    assert.equal((await page.goto(origin+'/setup')).status(),200);
    await page.getByLabel('Email').fill('test@example.invalid');
    await page.getByLabel('Password',{exact:true}).fill('synthetic-password');
    await page.getByLabel('Setup token').fill(token);
    const pending = page.waitForResponse(r=>r.url()===origin+'/setup/login');
    await page.getByRole('button',{name:'Sign in'}).click();
    const response = await pending;
    assert.equal(await response.request().headerValue('origin'),origin);
    const result = await response.json();
    if (token==='wrong-token') {
      assert.equal(response.status(),403);
      assert.equal(result.status,'SETUP_TOKEN_REJECTED');
      assert.match(result.message,/not the MCP access token/);
      assert.doesNotMatch(JSON.stringify(result),/wrong-token|synthetic-password/);
      assert.equal((await fetch(origin+'/readyz')).status,503);
    } else {
      assert.equal(response.status(),200);
      assert.deepEqual(result,{status:'AUTH_SAVED',ready:true});
    }
  }
  assert.equal((await fetch(origin+'/readyz')).status,200);
  assert.equal((await page.goto(origin+'/setup')).status(),404);
} finally {
  child.kill();
  try { await browser?.close(); } finally { await rm(dir,{recursive:true,force:true}); }
}
