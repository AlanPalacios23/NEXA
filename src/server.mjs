import { createServer } from 'node:http';import { readFileSync,mkdirSync } from 'node:fs';import { randomUUID,timingSafeEqual } from 'node:crypto';import {createCore,verifyWebhook,peyQR,fail} from './core.mjs';
import {createMerchantSessions} from './merchant-sessions.mjs';
import {impactReport} from './impact-report.mjs';
import {paymentConfig} from './payment-config.mjs';
import {reconcileQR} from './pey-reconcile.mjs';
import {createRehearsals} from './rehearsals.mjs';
import {validateDemoDeployment} from '../scripts/demo-preflight.mjs';
const releaseSHA=process.env.NEXA_RELEASE_SHA;
if(releaseSHA!==undefined&&!/^[a-f0-9]{40}$/.test(releaseSHA))throw Error('SHA de despliegue inválido');
const releaseInfo=releaseSHA?{releaseSHA}:{};
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
if(process.env.PUBLIC_DEMO==='1')validateDemoDeployment(process.env);
const {mode,host,merchant,pilot,dbPath}=paymentConfig(process.env);
if(process.env.JURY_SANDBOX==='1'&&mode!=='demo')throw Error('El ensayo del jurado solo está disponible en modo demo');
const rehearsals=process.env.JURY_SANDBOX==='1'?createRehearsals():null;
const sweepTimer=rehearsals?setInterval(()=>rehearsals.sweep(),30_000):null;
sweepTimer?.unref();
mkdirSync('data',{recursive:true});const core=createCore(dbPath,{pilotOnly:mode==='pey',storageMode:mode});
if(mode==='demo'&&!core.lots().length)core.addLot({name:'Conchas artesanales',price:2500,cost:1000,capacity:80,usual:100,pickup:'Mañana · 16:00'});
if(mode==='pey'&&!core.lots().length)core.addLot({name:'Prueba CoDi NEXA · $0.01 MXN',price:1,cost:0,capacity:1,usual:1,pickup:'Piloto autorizado'});
const interrupted=core.recoverInterrupted();if(interrupted.demo||interrupted.pey)console.warn('NEXA: reservas interrumpidas marcadas para revisión',interrupted);
const baseCore=core;
const sessions=createMerchantSessions(merchant);let draining=false;
const html=readFileSync(new URL('../public/index.html',import.meta.url));
const staticTypes={
  '/manifest.webmanifest':'application/manifest+json; charset=utf-8',
  '/icon.svg':'image/svg+xml; charset=utf-8',
  '/icon-180.png':'image/png','/icon-192.png':'image/png','/icon-512.png':'image/png','/icon-maskable-512.png':'image/png',
  '/sw.js':'text/javascript; charset=utf-8','/app.js':'text/javascript; charset=utf-8',
};
// Global bounded rate window; intentionally not keyed on spoofable forwarding headers.
let reserveWindow=0,reserveCount=0;function limitReservations(){const now=Date.now();if(now-reserveWindow>=60000){reserveWindow=now;reserveCount=0}if(++reserveCount>60)throw fail(429,'Demasiadas reservas. Intenta en un minuto.')}const same=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y)};
async function raw(req){const chunks=[];let total=0;for await(const c of req){total+=c.length;if(total>65536)throw fail(413,'Solicitud demasiado grande');chunks.push(c)}return Buffer.concat(chunks)}
async function json(req){try{const b=JSON.parse((await raw(req)).toString());if(!b||typeof b!=='object'||Array.isArray(b))throw fail(400,'Se requiere un objeto JSON');return b}catch(e){if(e.status)throw e;throw fail(400,'JSON inválido')}}
const server=createServer(async(req,res)=>{let rehearsal;res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");const send=(s,b)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(b))};try{const p=new URL(req.url,'http://localhost').pathname,m=req.method;if(m==='GET'&&p==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)}if(m==='GET'&&Object.hasOwn(staticTypes,p)){res.writeHead(200,{'Content-Type':staticTypes[p]});return res.end(readFileSync(new URL('../public'+p,import.meta.url)))}if(m==='GET'&&p==='/api/health')return send(200,{mode,status:'ok',version,realPaymentsEnabled:mode==='pey',pilotRestricted:mode==='pey',jurySandbox:!!rehearsals,...releaseInfo});if(m==='GET'&&p==='/api/ready'){let database=false;try{database=baseCore.db.prepare('SELECT 1 AS ok').get().ok===1}catch{}const ready=database&&!draining;return send(ready?200:503,{ready,database,mode,version,realPaymentsEnabled:mode==='pey',...releaseInfo})}if(draining)throw fail(503,'Servicio reiniciando; consulta tu pedido antes de repetir');
const scope=req.headers['x-nexa-rehearsal'];
if(p==='/api/rehearsal'){
 if(!rehearsals||req.headers['sec-fetch-site']==='cross-site')throw fail(404,'Ruta no encontrada');
 if(m==='POST')return send(201,rehearsals.start(scope));
 if(m==='DELETE'){rehearsals.end(scope);return send(200,{ok:true})}
 if(m==='GET'){rehearsal=rehearsals.acquire(scope);return send(200,{expiresAt:rehearsal.expiresAt})}
 throw fail(405,'Método no permitido');
}
if(scope!==undefined){
 if(!rehearsals||req.headers['sec-fetch-site']==='cross-site')throw fail(404,'Ruta no encontrada');
 rehearsal=rehearsals.acquire(scope,m!=='GET');
}
const core=rehearsal?.core??baseCore;
if(m==='GET'&&p==='/api/lots')return send(200,core.lots().map(({cost,usual,prediction,recommendation,...l})=>l));if(m==='POST'&&p==='/api/business/login'){if(rehearsal)throw fail(409,'El ensayo no utiliza credenciales');const b=await json(req);return send(200,sessions.login(b.credential))}if(p.startsWith('/api/business')){const session=String(req.headers.authorization||'').replace(/^Bearer /,'');if(!rehearsal&&!sessions.valid(session))throw fail(401,'Sesión comercial requerida o vencida');if(m==='POST'&&p==='/api/business/logout'){if(!rehearsal)sessions.logout(session);return send(200,{ok:true})}if(m==='GET'&&p==='/api/business/impact.csv'){res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="nexa-impact.csv"'});return res.end(impactReport(core.business().impact,mode))}if(m==='GET'&&p==='/api/business')return send(200,core.business());if(m==='POST'&&p==='/api/business/lots')return send(201,{id:core.addLot(await json(req))});if(m==='POST'&&p==='/api/business/reconcile'&&mode==='pey'){const b=await json(req);const result=await reconcileQR({core,qrId:b.qrId,key:process.env.PEY_API_KEY});return send(200,{result})}if(m==='POST'&&p==='/api/business/close-lot'){const b=await json(req);return send(201,core.closeLot(b.id,b))}if(m==='POST'&&p==='/api/business/deliver'){const b=await json(req);if(!core.deliver(b.id,b.code))throw fail(409,'Código incorrecto o entrega no disponible');return send(200,{ok:true})}}
if(m==='POST'&&p==='/api/orders'){if(mode==='pey'&&!same(req.headers.authorization,`Bearer ${pilot}`))throw fail(403,'Se requiere autorización de piloto CoDi');if(!rehearsal)limitReservations();const b=await json(req),o=core.reserve(b.lotId,b.qty,mode,b.requestKey??null);if(o.replayed)return send(200,{id:o.id,token:o.token,status:core.customer(o.id,o.token).status});try{if(mode==='demo')core.attach(o.id,`demo-${o.id}`);else{const q=await peyQR(o,process.env.PEY_API_KEY,{bankAccountId:process.env.PEY_BANK_ACCOUNT_ID});core.attach(o.id,q.id,q.qrImage)}}catch{core.review(o.id);return send(202,{id:o.id,token:o.token,status:'review'})}return send(201,{id:o.id,token:o.token,status:core.customer(o.id,o.token).status})}
const match=p.match(/^\/api\/orders\/([a-f0-9-]+)(\/(?:simulate|cancel))?$/);if(match){const token=String(req.headers.authorization||'').replace(/^Bearer /,'');const o=core.customer(match[1],token);if(m==='GET'&&!match[2])return send(200,o);if(m==='POST'&&match[2]==='/cancel')return send(200,core.cancelDemo(match[1],token));if(m==='POST'&&match[2]==='/simulate'&&mode==='demo'&&o.mode==='demo'){if(o.status==='pending')core.apply({type:'codi.qr.payment_received',transactionId:randomUUID(),codiQrId:o.qr_id,amount:o.amount/100,datePaid:Math.floor(Date.now()/1000)},'demo');return send(200,core.customer(o.id,token))}}
if(m==='POST'&&p==='/api/webhooks/pey'&&mode==='pey'){const event=verifyWebhook(await raw(req),req.headers,process.env.PEY_WEBHOOK_SECRET);if(event?.apiKeyId!==process.env.PEY_API_KEY_ID||event?.bankAccountId!==process.env.PEY_BANK_ACCOUNT_ID)throw fail(401,'Cuenta o API key no autorizada');return send(200,{result:core.apply(event,'pey')})}send(404,{error:'Ruta no encontrada'})}catch(e){send(e.status||500,{error:e.status?e.message:'Error interno'})}finally{rehearsal?.release()}});server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
function shutdown(){if(draining)return;draining=true;const timer=setTimeout(()=>{server.closeAllConnections();process.exit(1)},35000);timer.unref();server.close(()=>{clearTimeout(timer);clearInterval(sweepTimer);rehearsals?.clear();baseCore.db.close();process.exitCode=0});server.closeIdleConnections()}
process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
server.listen(Number(process.env.PORT||18300),host,()=>console.log(`NEXA ${mode}: http://${process.env.HOST||'127.0.0.1'}:${server.address().port}`));
