import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
const dir=await mkdtemp(join(tmpdir(),'nexa-browser-'));
const merchant='browser-test-only-merchant-token-32';
const server=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',PAYMENT_MODE:'demo',DB_PATH:join(dir,'browser.sqlite'),MERCHANT_TOKEN:merchant},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const origin=await new Promise((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(Error('server timeout')),10000);server.stdout.on('data',c=>{out+=c;const m=out.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0])}});server.once('exit',code=>{clearTimeout(timer);reject(Error('server exited '+code))})});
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
 assert.deepEqual(errors,[]);console.log('NEXA browser smoke PASS (mobile, desktop, checkout, reload, delivery, closure, CSV)');
}finally{await browser?.close();if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done}await rm(dir,{recursive:true,force:true})}
