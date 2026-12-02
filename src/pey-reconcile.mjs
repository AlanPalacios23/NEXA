import {fail} from './core.mjs';
// Read-only provider reconciliation; caller supplies a locally known QR.
// Never release inventory merely because an API query returned no payments.
export async function reconcileQR({core,qrId,key,fetcher=fetch,maxPages=20}){
 if(typeof qrId!=='string'||!qrId||qrId.length>128||typeof key!=='string'||!key||!Number.isSafeInteger(maxPages)||maxPages<1||maxPages>100)throw fail(400,'Parámetros de conciliación inválidos');
 const local=core.db.prepare("SELECT id FROM orders WHERE qr_id=? AND mode='pey'").get(qrId);
 if(!local)throw fail(404,'QR no asociado a un pedido Pey');
 let cursor=null;const seen=new Set(),events=[];
 for(let page=0;page<maxPages;page++){
  const url=new URL('https://api.pey.mx/transaction/codi/qr/'+encodeURIComponent(qrId));if(cursor)url.searchParams.set('nextToken',cursor);
  const r=await fetcher(url,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!r.ok)throw fail(502,'No se pudo conciliar con Pey');
  const data=await r.json();
  if(!Array.isArray(data?.items)||data.items.length>20||!(data.nextToken===null||typeof data.nextToken==='string'&&data.nextToken.length>0))throw fail(502,'Respuesta de conciliación inválida');
  for(const row of data.items){
   if(row?.status==='PENDING')continue;
   if(row?.status!=='PAID'||row.currency!=='MXN'||row.paymentMethod!=='CODI'||typeof row.id!=='string'||!row.id||row.id.length>128||!Number.isSafeInteger(row.datePaid)||!Number.isFinite(row.amount)||row.amount<=0||!Number.isSafeInteger(Math.round(row.amount*100))||Math.abs(row.amount*100-Math.round(row.amount*100))>0.000001)throw fail(502,'Transacción de conciliación inválida');
   events.push({type:'codi.qr.payment_received',transactionId:row.id,codiQrId:qrId,amount:row.amount,datePaid:row.datePaid});
  }
  if(data.nextToken===null){return events.sort((a,b)=>a.datePaid-b.datePaid||a.transactionId.localeCompare(b.transactionId)).map(e=>({id:e.transactionId,result:core.apply(e,'pey')}))}
  if(seen.has(data.nextToken))throw fail(502,'Paginación repetida');seen.add(data.nextToken);cursor=data.nextToken;
 }
 throw fail(502,'Conciliación incompleta: límite de páginas');
}
