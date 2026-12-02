import { DatabaseSync } from 'node:sqlite';
import { randomUUID, randomBytes, randomInt, createHmac, timingSafeEqual } from 'node:crypto';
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
export function createCore(path=':memory:', {clock=Date.now}={}){
 const db=new DatabaseSync(path);db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS lots(id TEXT PRIMARY KEY,name TEXT NOT NULL,price INTEGER NOT NULL,cost INTEGER NOT NULL,capacity INTEGER NOT NULL,usual INTEGER NOT NULL,pickup TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,token TEXT NOT NULL,lot_id TEXT NOT NULL REFERENCES lots(id),qty INTEGER NOT NULL,amount INTEGER NOT NULL,status TEXT NOT NULL,code TEXT NOT NULL,qr_id TEXT UNIQUE,qr_image TEXT,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,mode TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS transactions(id TEXT PRIMARY KEY,qr_id TEXT,amount INTEGER,disposition TEXT NOT NULL,created INTEGER NOT NULL,mode TEXT NOT NULL);`);
 const run=(q,...a)=>db.prepare(q).run(...a),get=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a);
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
 // Only simulated reservations can safely release inventory on a local clock. Real QR payments require reconciliation.
 function expireDemo(){return run("UPDATE orders SET status='expired' WHERE mode='demo' AND status IN ('creating','pending','review') AND expires<=?",clock()).changes}
 function lots(){expireDemo();return all(`SELECT l.*,COALESCE(SUM(CASE WHEN o.status IN ('paid','delivered') THEN o.qty ELSE 0 END),0) paid,COALESCE(SUM(CASE WHEN o.status IN ('creating','pending','review') THEN o.qty ELSE 0 END),0) held FROM lots l LEFT JOIN orders o ON o.lot_id=l.id GROUP BY l.id`).map(l=>({...l,available:l.capacity-l.paid-l.held,recommendation:Math.min(l.capacity,Math.max(l.paid,Math.ceil(l.paid*1.15)))}))}
 function addLot(v){if(!v||typeof v.name!=='string'||!v.name.trim()||v.name.length>60||!integer(v.price,1,10000000)||!integer(v.cost,0,10000000)||!integer(v.capacity,1,10000)||!integer(v.usual,1,10000)||typeof v.pickup!=='string'||!v.pickup.trim()||v.pickup.length>80)throw fail(400,'Datos de lote inválidos');const id=randomUUID();run('INSERT INTO lots VALUES(?,?,?,?,?,?,?)',id,v.name.trim(),v.price,v.cost,v.capacity,v.usual,v.pickup.trim());return id}
 function reserve(lotId,qty,mode){return tx(()=>{const l=lots().find(x=>x.id===lotId);if(!l||!integer(qty,1,100)||qty>l.available)throw fail(409,'Cantidad no disponible');const id=randomUUID(),token=randomBytes(32).toString('hex');run('INSERT INTO orders(id,token,lot_id,qty,amount,status,code,expires,mode) VALUES(?,?,?,?,?,?,?,?,?)',id,token,lotId,qty,l.price*qty,'creating',String(randomInt(100000,1000000)),clock()+600000,mode);return get('SELECT * FROM orders WHERE id=?',id)})}
 function attach(id,qrId,image=null){run("UPDATE orders SET qr_id=?,qr_image=?,status='pending' WHERE id=? AND status='creating'",qrId,image,id)}
 function review(id){run("UPDATE orders SET status='review' WHERE id=? AND status='creating'",id)}
 function customer(id,token){expireDemo();const o=get('SELECT * FROM orders WHERE id=?',id);if(!o||!eq(o.token,token))throw fail(404,'Pedido no encontrado');const {token:t,code,attempts,...rest}=o;return {...rest,...(['paid','delivered'].includes(o.status)?{code}:{})}}
 function apply(event,mode){if(event.type!=='codi.qr.payment_received')return 'ignored';const {transactionId:id,codiQrId:qr,amount}=event;if(typeof id!=='string'||!id||typeof qr!=='string'||!qr||typeof amount!=='number'||!Number.isFinite(amount)||amount<=0||!integer(Math.round(amount*100),1,Number.MAX_SAFE_INTEGER)||Math.abs(amount*100-Math.round(amount*100))>0.000001)throw fail(400,'Evento inválido');const cents=Math.round(amount*100);return tx(()=>{expireDemo();if(get('SELECT id FROM transactions WHERE id=?',id))return 'replayed';const o=get('SELECT * FROM orders WHERE qr_id=? AND mode=?',qr,mode);let result='unknown_qr';if(o){if(o.status!=='pending')result='extra_or_review';else if(o.amount!==cents)result='amount_mismatch';else if(!Number.isFinite(event.datePaid)||event.datePaid*1000>=o.expires||event.datePaid*1000<o.expires-600000-1000||event.datePaid*1000>clock()+300000)result='late_or_missing_date';else{result='accepted';run("UPDATE orders SET status='paid' WHERE id=?",o.id)}}run('INSERT INTO transactions VALUES(?,?,?,?,?,?)',id,qr,cents,result,clock(),mode);return result})}
 function deliver(id,code){return tx(()=>{const o=get('SELECT * FROM orders WHERE id=?',id);if(!o||o.status!=='paid'||o.attempts>=5)return false;if(!eq(o.code,code)){run('UPDATE orders SET attempts=attempts+1 WHERE id=?',id);return false}run("UPDATE orders SET status='delivered' WHERE id=?",id);return true})}
 function business(){return {lots:lots(),orders:all('SELECT id,lot_id,qty,amount,status,mode,expires FROM orders ORDER BY rowid DESC'),transactions:all('SELECT * FROM transactions ORDER BY rowid DESC')}}
 return {db,lots,addLot,reserve,attach,review,customer,apply,deliver,business,expireDemo};
}
export async function peyQR(order,key){const r=await fetch('https://api.pey.mx/codi/qr',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({amount:order.amount/100,concept:`NEXA ${order.id.slice(0,8)}`,expiration:600,generateImage:true,metadata:{orderId:order.id}}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw fail(502,'Pey no confirmó la creación del cobro');const data=await r.json();if(typeof data.id!=='string'||!data.id||typeof data.qrImage!=='string'||!data.qrImage)throw fail(502,'Respuesta de Pey incompleta');return data}
