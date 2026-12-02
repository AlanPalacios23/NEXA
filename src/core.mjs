import { DatabaseSync } from 'node:sqlite';
import {forecast,summarize} from './intelligence.mjs';
import { randomUUID, randomBytes, randomInt, createHmac, createHash, timingSafeEqual } from 'node:crypto';
export const fail=(status,message)=>Object.assign(new Error(message),{status});
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const eq=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y)};
export function verifyWebhook(raw,headers,secret,now=Date.now()){
 const id=headers['webhook-id'],ts=headers['webhook-timestamp'],sig=headers['webhook-signature'];
 if(!secret||typeof id!=='string'||typeof ts!=='string'||!/^\d+$/.test(ts)||Math.abs(now/1000-Number(ts))>300||typeof sig!=='string')throw fail(401,'Firma inválida');
 const key=Buffer.from(secret.replace(/^whsec_/,''),'base64');
 const expected=createHmac('sha256',key).update(`${id}.${ts}.`).update(raw).digest('base64');
 if(!sig.split(' ').some(s=>s.startsWith('v1,')&&eq(s.slice(3),expected)))throw fail(401,'Firma inválida');
 try { return JSON.parse(raw.toString()); } catch { throw fail(400,'JSON inválido'); }
}
export function createCore(path=':memory:', {clock=Date.now,pilotOnly=false,storageMode=null}={}){
 const db=new DatabaseSync(path);db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS instance_identity(slot INTEGER PRIMARY KEY CHECK(slot=1),mode TEXT NOT NULL CHECK(mode IN ('demo','pey')));
 CREATE TABLE IF NOT EXISTS lots(id TEXT PRIMARY KEY,name TEXT NOT NULL,price INTEGER NOT NULL,cost INTEGER NOT NULL,capacity INTEGER NOT NULL,usual INTEGER NOT NULL,pickup TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,token TEXT NOT NULL,lot_id TEXT NOT NULL REFERENCES lots(id),qty INTEGER NOT NULL,amount INTEGER NOT NULL,status TEXT NOT NULL,code TEXT NOT NULL,qr_id TEXT UNIQUE,qr_image TEXT,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,mode TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS lot_creation_requests(key_hash TEXT PRIMARY KEY, payload_hash TEXT NOT NULL, lot_id TEXT NOT NULL UNIQUE REFERENCES lots(id));
 CREATE TABLE IF NOT EXISTS reservation_requests(key_hash TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id));
 CREATE TABLE IF NOT EXISTS transactions(id TEXT PRIMARY KEY,qr_id TEXT,amount INTEGER,disposition TEXT NOT NULL,created INTEGER NOT NULL,mode TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS orphan_payments(transaction_id TEXT PRIMARY KEY REFERENCES transactions(id),qr_id TEXT NOT NULL,date_paid INTEGER NOT NULL,order_id TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS lot_results(lot_id TEXT PRIMARY KEY REFERENCES lots(id),produced INTEGER NOT NULL,walkin INTEGER NOT NULL,sold INTEGER NOT NULL,waste INTEGER NOT NULL,cost INTEGER NOT NULL,usual INTEGER NOT NULL,closed_at INTEGER NOT NULL);`);
 const run=(q,...a)=>db.prepare(q).run(...a),get=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a);
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
 if(storageMode!==null){try{tx(()=>{if(!['demo','pey'].includes(storageMode)||pilotOnly!==(storageMode==='pey'))throw Error('Modo de almacenamiento inválido');const marker=get('SELECT mode FROM instance_identity WHERE slot=1');if(marker&&marker.mode!==storageMode)throw Error('Base de datos de otro modo');if(get('SELECT id FROM orders WHERE mode<>? LIMIT 1',storageMode)||get('SELECT id FROM transactions WHERE mode<>? LIMIT 1',storageMode))throw Error('Base de datos contiene operaciones de otro modo');if(!marker)run('INSERT INTO instance_identity VALUES(1,?)',storageMode)})}catch(err){db.close();throw err}}
 // Only simulated reservations can safely release inventory on a local clock. Real QR payments require reconciliation.
 function expireDemo(){return run("UPDATE orders SET status='expired' WHERE mode='demo' AND status IN ('creating','pending','review') AND expires<=?",clock()).changes}
 function lots(){expireDemo();return all(`SELECT l.*,COALESCE(SUM(CASE WHEN o.status IN ('paid','delivered') THEN o.qty ELSE 0 END),0) paid,COALESCE(SUM(CASE WHEN o.status IN ('creating','pending','review') THEN o.qty ELSE 0 END),0) held FROM lots l LEFT JOIN orders o ON o.lot_id=l.id GROUP BY l.id`).map(l=>{const closed=get('SELECT * FROM lot_results WHERE lot_id=?',l.id)||null;const history=all('SELECT r.walkin FROM lot_results r JOIN lots p ON p.id=r.lot_id WHERE lower(p.name)=lower(?) AND p.id<>? ORDER BY r.closed_at DESC LIMIT 7',l.name,l.id);const prediction=forecast({paid:l.paid,capacity:l.capacity,history});return {...l,closed:!!closed,available:closed?0:l.capacity-l.paid-l.held,recommendation:prediction.units,prediction}})}
 function addLot(v){
  if(!v||typeof v.name!=='string'||!v.name.trim()||v.name.length>60||!integer(v.price,1,10000000)||!integer(v.cost,0,10000000)||!integer(v.capacity,1,10000)||!integer(v.usual,1,10000)||typeof v.pickup!=='string'||!v.pickup.trim()||v.pickup.length>80)throw fail(400,'Datos de lote inválidos');
  const fields=[v.name.trim(),v.price,v.cost,v.capacity,v.usual,v.pickup.trim()];
  const key=v.requestKey??null;
  if(key!==null&&(typeof key!=='string'||! /^[a-f0-9]{64}$/.test(key)))throw fail(400,'Clave de publicación inválida');
  const hash=value=>createHash('sha256').update(value).digest('hex');
  const keyHash=key===null?null:hash(key);
  return tx(()=>{
   const payloadHash=keyHash?hash(JSON.stringify(fields)):null;
   if(keyHash){
    const prior=get('SELECT lot_id,payload_hash FROM lot_creation_requests WHERE key_hash=?',keyHash);
    if(prior){
     if(prior.payload_hash!==payloadHash)throw fail(409,'Esta publicación ya corresponde a otro lote.');
     return prior.lot_id;
    }
   }
   const id=randomUUID();run('INSERT INTO lots VALUES(?,?,?,?,?,?,?)',id,...fields);
   if(keyHash)run('INSERT INTO lot_creation_requests VALUES(?,?,?)',keyHash,payloadHash,id);
   return id;
  });
 }
 function reserve(lotId,qty,mode,requestKey=null){if(storageMode!==null&&mode!==storageMode)throw fail(409,'Modo de reserva no permitido');if(requestKey!==null&&(typeof requestKey!=='string'||! /^[a-f0-9]{64}$/.test(requestKey)))throw fail(400,'Clave de reserva inválida');const hash=requestKey===null?null:createHash('sha256').update(requestKey).digest('hex');return tx(()=>{if(hash){const prior=get('SELECT o.* FROM reservation_requests r JOIN orders o ON o.id=r.order_id WHERE r.key_hash=?',hash);if(prior){if(prior.lot_id!==lotId||prior.qty!==qty||prior.mode!==mode)throw fail(409,'La solicitud ya pertenece a otra reserva');return {...prior,replayed:true}}}const l=lots().find(x=>x.id===lotId);if(pilotOnly&&(mode!=='pey'||qty!==1||l?.price!==1||get("SELECT id FROM orders LIMIT 1")))throw fail(409,'Piloto limitado a una sola reserva de $0.01 MXN');if(!l||l.closed||!integer(qty,1,100)||qty>l.available)throw fail(409,'Cantidad no disponible');const id=randomUUID(),token=randomBytes(32).toString('hex');run('INSERT INTO orders(id,token,lot_id,qty,amount,status,code,expires,mode) VALUES(?,?,?,?,?,?,?,?,?)',id,token,lotId,qty,l.price*qty,'creating',String(randomInt(100000,1000000)),clock()+600000,mode);if(hash)run('INSERT INTO reservation_requests VALUES(?,?)',hash,id);return get('SELECT * FROM orders WHERE id=?',id)})}
 function attach(id,qrId,image=null){return tx(()=>{const changed=run("UPDATE orders SET qr_id=?,qr_image=?,status='pending' WHERE id=? AND status='creating'",qrId,image,id).changes;if(!changed)throw fail(409,'Pedido no disponible para asociar QR');const o=get('SELECT * FROM orders WHERE id=?',id);if(o.mode==='pey'){for(const event of all("SELECT p.*,t.amount FROM orphan_payments p JOIN transactions t ON t.id=p.transaction_id WHERE p.qr_id=? AND p.order_id=? AND t.mode='pey' AND t.disposition='unknown_qr' ORDER BY p.date_paid,p.transaction_id",qrId,id)){const current=get('SELECT * FROM orders WHERE id=?',id);const result=classify(current,event.amount,event.date_paid);run('UPDATE transactions SET disposition=? WHERE id=?',result,event.transaction_id);run('DELETE FROM orphan_payments WHERE transaction_id=?',event.transaction_id)}}})}
 // Call once at process startup, before accepting requests. Never retry an uncertain provider POST.
 function recoverInterrupted(){return tx(()=>{const demo=run("UPDATE orders SET status='review' WHERE mode='demo' AND status='creating'").changes;const pey=run("UPDATE orders SET status='review' WHERE mode='pey' AND status='creating'").changes;expireDemo();return {demo,pey}})}
 function review(id){run("UPDATE orders SET status='review' WHERE id=? AND status='creating'",id)}
 function customer(id,token){expireDemo();const o=get('SELECT * FROM orders WHERE id=?',id);if(!o||!eq(o.token,token))throw fail(404,'Pedido no encontrado');const {token:t,code,attempts,...rest}=o;return {...rest,qr_image:o.status==='pending'&&clock()<o.expires?o.qr_image:null,...(['paid','delivered'].includes(o.status)?{code}:{})}}
 function cancelDemo(id,token){return tx(()=>{const o=customer(id,token);if(o.mode!=='demo')throw fail(409,'El cobro bancario requiere conciliación');if(o.status==='cancelled'||o.status==='expired')return o;if(!['pending','creating','review'].includes(o.status))throw fail(409,'No se puede cancelar un pedido confirmado');run("UPDATE orders SET status='cancelled',qr_image=NULL WHERE id=?",id);return customer(id,token)})}
 function classify(o,cents,datePaid){if(o.status!=='pending')return 'extra_or_review';if(o.amount!==cents)return 'amount_mismatch';if(!Number.isSafeInteger(datePaid)||datePaid*1000>=o.expires||datePaid*1000<o.expires-600000-1000||datePaid*1000>clock()+300000)return 'late_or_missing_date';run("UPDATE orders SET status='paid' WHERE id=?",o.id);return 'accepted'}
 function apply(event,mode){if(storageMode!==null&&mode!==storageMode)throw fail(409,'Modo de pago no permitido');if(!event||typeof event!=='object')throw fail(400,'Evento inválido');if(event.type!=='codi.qr.payment_received')return 'ignored';const {transactionId:id,codiQrId:qr,amount}=event;if(typeof id!=='string'||!id||id.length>128||typeof qr!=='string'||!qr||qr.length>128||typeof amount!=='number'||!Number.isFinite(amount)||amount<=0||!integer(Math.round(amount*100),1,Number.MAX_SAFE_INTEGER)||Math.abs(amount*100-Math.round(amount*100))>0.000001)throw fail(400,'Evento inválido');const cents=Math.round(amount*100);return tx(()=>{expireDemo();if(get('SELECT id FROM transactions WHERE id=?',id))return 'replayed';const o=get('SELECT * FROM orders WHERE qr_id=? AND mode=?',qr,mode);const result=o?classify(o,cents,event.datePaid):'unknown_qr';run('INSERT INTO transactions VALUES(?,?,?,?,?,?)',id,qr,cents,result,clock(),mode);const ref=event.metadata?.externalMetadata?.orderId;if(!o&&mode==='pey'&&typeof ref==='string'&&Number.isSafeInteger(event.datePaid)&&get("SELECT id FROM orders WHERE id=? AND mode='pey' AND status='creating'",ref))run('INSERT INTO orphan_payments VALUES(?,?,?,?)',id,qr,event.datePaid,ref);return result})}
 function deliver(id,code){return tx(()=>{const o=get('SELECT * FROM orders WHERE id=?',id);if(!o)return false;if(o.status==='delivered')return eq(o.code,code);if(o.status!=='paid'||o.attempts>=5)return false;if(!eq(o.code,code)){run('UPDATE orders SET attempts=attempts+1 WHERE id=?',id);return false}run("UPDATE orders SET status='delivered' WHERE id=?",id);return true})}
 function closeLot(id,v){return tx(()=>{
 const prior=get('SELECT * FROM lot_results WHERE lot_id=?',id);
 if(prior){
  if(v&&prior.produced===v.produced&&prior.walkin===v.walkin&&prior.waste===v.waste)return prior;
  throw fail(409,'Este lote ya se cerró con otros valores.');
 }
 const l=lots().find(x=>x.id===id);if(!l||l.closed)throw fail(409,'Lote no disponible para cierre');if(l.held||get("SELECT id FROM orders WHERE lot_id=? AND status='paid'",id))throw fail(409,'Resuelve reservas y entregas antes del cierre');const delivered=get("SELECT COALESCE(SUM(qty),0) AS n FROM orders WHERE lot_id=? AND status='delivered'",id).n;if(!v||!integer(v.produced,0,l.capacity)||!integer(v.walkin,0,l.capacity)||!integer(v.waste,0,l.capacity)||v.produced<delivered+v.walkin||v.waste>v.produced-delivered-v.walkin)throw fail(400,'Producción, ventas y merma inconsistentes');run('INSERT INTO lot_results VALUES(?,?,?,?,?,?,?,?)',id,v.produced,v.walkin,delivered+v.walkin,v.waste,l.cost,l.usual,clock());return get('SELECT * FROM lot_results WHERE lot_id=?',id)})}
 function business(){const results=all('SELECT r.*,l.name FROM lot_results r JOIN lots l ON l.id=r.lot_id ORDER BY r.closed_at DESC');return {results,impact:summarize(results),lots:lots(),orders:all('SELECT o.id,o.lot_id,o.qty,o.amount,o.status,o.mode,o.expires,o.qr_id,l.name AS product FROM orders o JOIN lots l ON l.id=o.lot_id ORDER BY o.rowid DESC'),transactions:all('SELECT * FROM transactions ORDER BY rowid DESC')}}
 return {db,lots,addLot,reserve,attach,review,customer,apply,deliver,business,expireDemo,closeLot,cancelDemo,recoverInterrupted};
}
export async function peyQR(order,key,{fetcher=fetch,bankAccountId}={}){const r=await fetcher('https://api.pey.mx/codi/qr',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({amount:order.amount/100,concept:`NEXA ${order.id.slice(0,8)}`,expiration:600,generateImage:true,...(bankAccountId?{bankAccountId}:{}),metadata:{orderId:order.id}}),signal:AbortSignal.timeout(15000),redirect:'error'});if(!r.ok)throw fail(502,'Pey no confirmó la creación del cobro');const data=await r.json();if(typeof data?.id!=='string'||!data.id||data.id.length>128)throw fail(502,'Respuesta de Pey incompleta');const image=typeof data.qrImage==='string'&&data.qrImage.length<=2000000&&/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(data.qrImage)?data.qrImage:null;return {id:data.id,qrImage:image}}
