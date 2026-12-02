import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
const dir=await mkdtemp(join(tmpdir(),'nexa-browser-'));
const merchant='browser-test-only-merchant-token-32';
let server,browser;
function startServer(port='0'){
  server=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:port,PAYMENT_MODE:'demo',JURY_SANDBOX:'1',DB_PATH:join(dir,'browser.sqlite'),MERCHANT_TOKEN:merchant},stdio:['ignore','pipe','inherit']});
  return new Promise((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(Error('server timeout')),10000);server.stdout.on('data',c=>{out+=c;const m=out.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0])}});server.once('error',e=>{clearTimeout(timer);reject(e)});server.once('exit',code=>{clearTimeout(timer);reject(Error('server exited '+code))})});
}
async function stopServer(){
  if(server&&server.exitCode===null&&server.signalCode===null){
    const done=once(server,'exit');server.kill();await done;
  }
}
try{
 const origin=await startServer();
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin);await page.getByRole('heading',{name:'Reserva. Paga. Recoge.'}).waitFor();
 await page.getByRole('searchbox').fill('inexistente');await page.getByText('No encontramos productos').waitFor();await page.getByRole('searchbox').fill('conchas');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 // Simulate a committed reservation whose HTTP response never reaches the customer.
 let lost=false;await page.route('**/api/orders',async route=>{if(route.request().method()==='POST'&&!lost){lost=true;const response=await route.fetch();assert.equal(response.status(),201);await route.abort('failed')}else await route.continue()});
 await page.getByLabel('Cantidad').fill('2');assert.match(await page.locator('output').textContent(),/50\.00/);await page.getByRole('button',{name:'Reservar con CoDi'}).click();await page.getByRole('heading',{name:'Recuperar reserva pendiente'}).waitFor();await page.reload();await page.getByRole('button',{name:'Recuperar pedido'}).click();
 await page.getByRole('heading',{name:'Paga con CoDi'}).waitFor();await page.getByRole('button',{name:'Simular confirmación'}).click();await page.getByRole('heading',{name:'Reserva confirmada'}).waitFor();
 const pin=await page.locator('.notice strong').textContent();assert.match(pin,/^\d{6}$/);
 await page.reload();await page.getByRole('heading',{name:'Mis pedidos'}).waitFor();await page.getByRole('button',{name:/Pedido [a-f0-9]/}).click();await page.getByRole('heading',{name:'Reserva confirmada'}).waitFor();
 await page.getByRole('button',{name:'Negocio'}).click();await page.getByLabel('Token de comercio').fill(merchant);await page.getByRole('button',{name:'Entrar'}).click();await page.getByRole('heading',{name:'Tu negocio en control'}).waitFor();assert.equal(await page.locator('form[data-order]').count(),1);await page.getByRole('button',{name:'Impacto',exact:true}).click();await page.getByRole('heading',{name:'Impacto observado'}).waitFor();
 await page.getByLabel('Filtrar pedidos').selectOption('delivered');await page.getByText('No hay pedidos en este estado.').waitFor();await page.getByLabel('Filtrar pedidos').selectOption('paid');await page.getByLabel('Código de recogida').fill(pin);await page.getByRole('button',{name:'Validar entrega'}).click();await page.locator('.order-row[data-state="delivered"]').waitFor();
 await page.getByLabel('Producción real').fill('10');await page.getByLabel('Ventas sin reserva').fill('4');await page.getByLabel('Merma real (piezas)').fill('2');await page.getByRole('button',{name:'Registrar cierre definitivo'}).click();await page.getByText('Producción registrada: 10').waitFor();
 const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar reporte CSV'}).click();assert.equal((await downloaded).suggestedFilename(),'nexa-impact.csv');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.setViewportSize({width:1440,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.getByRole('button',{name:'Cerrar sesión comercial'}).click();await page.getByRole('heading',{name:'Reserva. Paga. Recoge.'}).waitFor();await page.getByRole('button',{name:'Negocio'}).click();await page.getByRole('heading',{name:'Acceso comercial'}).waitFor();
 assert.deepEqual(errors,[]);
 const mobile=await browser.newContext({viewport:{width:320,height:720},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
 const iphone=await mobile.newPage();
 await iphone.goto(origin);
 await iphone.getByRole('heading',{name:'Reserva. Paga. Recoge.'}).waitFor();
 await iphone.getByRole('button',{name:'Instalar NEXA'}).click();
 await iphone.getByText('En Safari, toca Compartir', {exact:false}).waitFor();
 assert.equal(await iphone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await iphone.evaluate(()=>navigator.serviceWorker.ready);
 await iphone.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 // Chromium's offline emulation applies to the page, not every worker request.
 await stopServer();
 await iphone.reload();
 await iphone.getByRole('heading',{name:'NEXA sin conexión'}).waitFor();
 assert.deepEqual(await iphone.evaluate(()=>caches.keys()),[]);
 assert.equal(await startServer(new URL(origin).port),origin);
 await iphone.getByRole('link',{name:'Volver a intentar'}).click();
 await iphone.getByRole('heading',{name:'Reserva. Paga. Recoge.'}).waitFor();
 await mobile.close();
 const reconnect=await browser.newContext({serviceWorkers:'block'});
 const recovering=await reconnect.newPage();
 let firstHealth=true;
 await recovering.route('**/api/health',route=>{if(firstHealth){firstHealth=false;return route.abort('failed')}return route.continue()});
 await recovering.goto(origin);
 await recovering.getByRole('alert').filter({hasText:/No pudimos conectar/}).waitFor();
 await recovering.evaluate(()=>window.dispatchEvent(new Event('online')));
 await recovering.getByRole('heading',{name:'Reserva. Paga. Recoge.'}).waitFor();
 await reconnect.close();
 const first=await browser.newContext({acceptDownloads:true});
 const second=await browser.newContext();
 const one=await first.newPage(),two=await second.newPage();
 for(const p of [one,two]){
   await p.goto(origin);
   await p.getByRole('button',{name:'Empezar ensayo'}).click();
   await p.getByText('ENSAYO DEL JURADO · Sin dinero real').waitFor();
   await p.getByRole('button',{name:'Reservar con CoDi'}).waitFor();
 }
 await one.getByLabel('Cantidad').fill('2');
 await one.getByRole('button',{name:'Reservar con CoDi'}).click();
 await one.getByRole('button',{name:'Simular confirmación'}).click();
 await one.getByRole('heading',{name:'Reserva confirmada'}).waitFor();
 await one.reload();
 await one.getByRole('heading',{name:'Mis pedidos'}).waitFor();
 await one.getByRole('button',{name:/Pedido [a-f0-9]/}).click();
 await one.getByRole('heading',{name:'Reserva confirmada'}).waitFor();
 const trialPin=await one.locator('.notice strong').textContent();
 await one.getByRole('button',{name:'Negocio'}).click();
 await one.getByRole('heading',{name:'Tu negocio en control'}).waitFor();
 await one.getByLabel('Código de recogida').fill(trialPin);
 await one.getByRole('button',{name:'Validar entrega'}).click();
 await one.locator('.order-row[data-state="delivered"]').waitFor();
 await one.getByLabel('Producción real').fill('10');
 await one.getByLabel('Ventas sin reserva').fill('4');
 await one.getByLabel('Merma real (piezas)').fill('2');
 await one.getByRole('button',{name:'Registrar cierre definitivo'}).click();
 await one.getByText('Producción registrada: 10').waitFor();
 const trialCsv=one.waitForEvent('download');await one.getByRole('button',{name:'Descargar reporte CSV'}).click();
 assert.equal((await trialCsv).suggestedFilename(),'nexa-impact.csv');
 await two.getByText('80 unidades disponibles').waitFor();
 await two.getByRole('button',{name:'Negocio'}).click();
 await two.getByRole('heading',{name:'Tu negocio en control'}).waitFor();
 assert.equal(await two.locator('form[data-order]').count(),0);
 await one.getByRole('button',{name:'Nuevo ensayo'}).click();
 await one.getByText('80 unidades disponibles').waitFor();
 await one.getByRole('button',{name:'Salir del ensayo'}).click();
 await one.getByText('DEMO · Sin dinero real',{exact:true}).waitFor();
 await one.getByRole('button',{name:'Negocio'}).click();
 await one.getByRole('heading',{name:'Acceso comercial'}).waitFor();
 await first.close();await second.close();
 console.log('NEXA browser smoke PASS (mobile, desktop, checkout, reload, delivery, closure, CSV, install guidance, offline, reconnect, isolated jury rehearsal)');
}finally{await browser?.close();await stopServer();await rm(dir,{recursive:true,force:true})}
