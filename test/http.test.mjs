import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';

test('flujo HTTP demo: reserva, pago, demanda, entrega y autorización', {timeout:15000}, async t=>{
  const dir=await mkdtemp(join(tmpdir(),'nexa-test-'));
  const merchant='test-only-token-32-characters-long';
  const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PAYMENT_MODE:'demo',PORT:'0',HOST:'127.0.0.1',MERCHANT_TOKEN:merchant,DB_PATH:join(dir,'test.sqlite')},stdio:['ignore','pipe','pipe']});
  t.after(async()=>{if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done}await rm(dir,{recursive:true,force:true})});
  const origin=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Server startup timeout')),5000);child.stdout.on('data',c=>{output+=c;const match=output.match(/http:\/\/127\.0\.0\.1:(\d+)/);if(match){clearTimeout(timer);resolve(match[0])}});child.on('error',e=>{clearTimeout(timer);reject(e)});child.on('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code))})});
  async function req(path,method='GET',body,token){const r=await fetch(origin+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}}
  const health=await req('/api/health');assert.equal(health.data.realPaymentsEnabled,false);
  const page=await fetch(origin+'/');assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/script-src 'self'/);assert.match(await page.text(),/src="\/app.js"/);
  const script=await fetch(origin+'/app.js');assert.equal(script.status,200);assert.match(script.headers.get('content-type'),/javascript/);assert.match(await script.text(),/async function showOrder/);
  const manifest=await fetch(origin+'/manifest.webmanifest');assert.equal(manifest.status,200);assert.equal((await manifest.json()).display,'standalone');
  const sw=await fetch(origin+'/sw.js');assert.equal(sw.status,200);assert.equal(sw.headers.get('cache-control'),'no-store');
  assert.equal((await req('/api/business')).status,401);
  assert.equal((await fetch(origin+'/api/business/impact.csv')).status,401);
  assert.equal((await req('/api/business','GET',null,'local-demo-only')).status,401);
  const lots=(await req('/api/lots')).data;
  const lot=lots[0];assert.equal(lot.available,80);
  const created=await req('/api/orders','POST',{lotId:lot.id,qty:2});assert.equal(created.status,201);
  const {id,token}=created.data;
  assert.equal((await req('/api/orders/'+id,'GET',null,'wrong')).status,404);
  const before=await req('/api/orders/'+id,'GET',null,token);assert.equal(before.data.code,undefined);
  const paid=await req('/api/orders/'+id+'/simulate','POST',null,token);assert.equal(paid.data.status,'paid');assert.match(paid.data.code,/^\d{6}$/);
  await req('/api/orders/'+id+'/simulate','POST',null,token);
  const business=await req('/api/business','GET',null,merchant);assert.equal(business.data.lots[0].paid,2);assert.equal(business.data.transactions.length,1);
  assert.equal((await req('/api/business/deliver','POST',{id,code:'wrong'},merchant)).status,409);
  assert.equal((await req('/api/business/deliver','POST',{id,code:paid.data.code},merchant)).status,200);
  assert.equal((await req('/api/orders/'+id,'GET',null,token)).data.status,'delivered');
  assert.equal((await req('/api/business/close-lot','POST',{id:lot.id,produced:10,walkin:4,waste:2},merchant)).status,201);
  const csv=await fetch(origin+'/api/business/impact.csv',{headers:{Authorization:'Bearer '+merchant}});assert.equal(csv.status,200);assert.match(csv.headers.get('content-type'),/text\/csv/);const report=await csv.text();assert.match(report,/origen,demostracion_simulada/);assert.match(report,/piezas_vendidas,6/);assert.match(report,/piezas_merma,2/);
});
test('modo Pey bloqueado antes de iniciar', {timeout:5000}, async()=>{const child=spawn(process.execPath,['src/server.mjs'],{env:{PATH:process.env.PATH,PAYMENT_MODE:'pey',MERCHANT_TOKEN:'test-only-token-32-characters-long'},stdio:['ignore','ignore','pipe']});let err='';child.stderr.on('data',c=>err+=c);const [code]=await once(child,'exit');assert.notEqual(code,0);assert.match(err,/Cobros reales bloqueados/)});
