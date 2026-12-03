const $=id=>document.getElementById(id), money=n=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n/100), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let rehearsal=null,juryAvailable=false;let mode,merchant='',order=null,screen='client',viewEpoch=0,lastOrderKey='',submitting=false,visibleExpiry=0;const scopeKey=()=>rehearsal?'rehearsal':mode;const storageKey=()=>`nexa-orders:${scopeKey()}`;const pendingKey=()=>`nexa-pending:${scopeKey()}`;const pendingLotKey=()=>`nexa-lot-pending:${scopeKey()}`;const readStored=(k,fallback)=>{try{return JSON.parse(sessionStorage.getItem(k))??fallback}catch{return fallback}};const writeStored=(k,v)=>{try{sessionStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};let history=[],pending=null;function remember(o){order=o;history=[o,...history.filter(x=>x.id!==o.id)].slice(0,20);writeStored(storageKey(),history)}function makeKey(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')}const statusLabel=s=>({creating:'Creando cobro',pending:'Pendiente de pago',paid:'Pago confirmado',delivered:'Entregado',expired:'Vencido',cancelled:'Cancelado',review:'En revisión'}[s]||'Estado desconocido');
const scopedHeader=(scope=rehearsal)=>scope?{'X-NEXA-Rehearsal':scope.token}:{};
async function boundedRequest(path,options,read){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(path,{...options,signal:controller.signal});
    return await read(response);
  }catch(error){
    if(controller.signal.aborted)throw Error('El servidor tardó en responder. Revisa el estado antes de repetir.');
    throw error;
  }finally{clearTimeout(timer)}
}
async function api(path,{method='GET',body,token}={}){
  const scope=rehearsal;
  const {response,data}=await boundedRequest('/api'+path,{method,headers:{
    ...scopedHeader(scope),...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})
  },...(body?{body:JSON.stringify(body)}:{})},async response=>{
    let data;
    try{data=await response.json()}catch(error){
      if(error.name==='AbortError')throw error;
      throw Error('El servidor no respondió correctamente. Consulta el estado antes de repetir.');
    }
    return {response,data};
  });
  if(scope!==rehearsal)throw new DOMException('Cambio de sesión','AbortError');
  if(!response.ok){
    if(response.status===401&&path.startsWith('/business')&&path!=='/business/login'){
      merchant='';if(screen==='business')await dashboard();
    }
    const error=Error(data.error||'Error de conexión');error.status=response.status;throw error;
  }
  return data;
}
function lockAction(button,fn){
  return async (...args)=>{
    if(button.disabled)return;
    button.disabled=true;
    try{return await fn(...args)}finally{button.disabled=false}
  };
}
function bindMutation(form,fn){
  const action=lockAction(form.querySelector('button'),()=>fn(form));
  form.onsubmit=event=>{event.preventDefault();safe(action)};
}
async function safe(fn){$('error').textContent='';try{await fn()}catch(e){if(e.name!=='AbortError')$('error').textContent=errorText(e)}}const bind=(id,fn)=>$(id).onclick=()=>safe(fn);function hideUnsafePayment(){const image=$('view').querySelector('img');if(image)image.hidden=true;const simulate=$('simulate');if(simulate)simulate.disabled=true;lastOrderKey=''}function nav(active){$('client').setAttribute('aria-pressed',String(active==='client'));$('business').setAttribute('aria-pressed',String(active==='business'))}function errorText(e){return e instanceof TypeError?'No pudimos conectar. Revisa internet y recupera tu pedido antes de repetir la operación.':e.message}
async function catalog(){screen='client';nav('client');const epoch=++viewEpoch;const lots=await api('/lots');if(epoch!==viewEpoch)return;$('view').innerHTML=`<div class="card hero"><small>COMPRA ANTICIPADA · COMERCIO LOCAL</small><h1>Reserva. Paga. Recoge.</h1><p>Compra local y ayuda a producir con menos desperdicio.</p><div class="journey" aria-label="Cómo funciona"><span>01 · Elige</span><span>02 · Paga con CoDi</span><span>03 · Recoge</span></div></div>${history.length?'<section class="card"><h2>Mis pedidos</h2><div id="order-history">'+history.map((o,i)=>`<button class="alt" data-history="${i}">Pedido ${esc(o.id.slice(0,8))}</button>`).join(' ')+'</div></section>':''}${pending?`<section class="card"><h2>Recuperar reserva pendiente</h2><p>Consulta el resultado de tu último intento sin duplicar la reserva.</p><form id="recover">${mode==='pey'?'<label>Token de piloto<input name="pilot" type="password" required></label>':''}<button>Recuperar pedido</button></form></section>`:''}<label for="catalog-search">Buscar productos</label><input id="catalog-search" type="search" placeholder="Ej. conchas" autocomplete="off"><p id="catalog-empty" hidden>No encontramos productos con ese nombre.</p><div class="grid" id="catalog-grid">${lots.map(l=>`<article class="card product-card"><div class="product-top"><span class="tag">${l.closed?'Lote cerrado':l.available?'Disponible':'Agotado'}</span><span class="muted">Recogida local</span></div><h2>${esc(l.name)}</h2><p class="muted">${esc(l.pickup)}</p><div class="metric">${money(l.price)} <span class="unit-price">/ pieza</span></div><p>${l.available} unidades disponibles</p><div class="progress" role="progressbar" aria-label="Capacidad comprometida" aria-valuemin="0" aria-valuemax="${l.capacity}" aria-valuenow="${l.capacity-l.available}"><span style="width:${100*(l.capacity-l.available)/l.capacity}%"></span></div><form data-lot="${l.id}" data-price="${l.price}">${mode==='pey'?'<label>Token de piloto<input name="pilot" type="password" autocomplete="off" required></label>':''}<label>Cantidad<input name="qty" type="number" min="1" max="${Math.min(l.available,100)}" value="1" required></label><div class="checkout-total"><span>Total a pagar</span><output aria-live="polite">${money(l.price)}</output></div><button ${l.available<=0||pending?'disabled':''}>Reservar con CoDi</button></form></article>`).join('')}</div>`;$('catalog-search').oninput=e=>{const q=e.target.value.trim().toLocaleLowerCase('es-MX');let matches=0;for(const item of $('catalog-grid').querySelectorAll('article')){const visible=item.querySelector('h2').textContent.toLocaleLowerCase('es-MX').includes(q);item.hidden=!visible;if(visible)matches++}$('catalog-empty').hidden=matches>0};document.querySelectorAll('[data-history]').forEach(b=>b.onclick=()=>safe(async()=>{order=history[Number(b.dataset.history)];await showOrder()}));if($('recover'))$('recover').onsubmit=e=>{e.preventDefault();safe(async()=>{if(submitting)return;submitting=true;const b=e.target.querySelector('button');b.disabled=true;try{const result=await api('/orders',{method:'POST',token:mode==='pey'?new FormData(e.target).get('pilot'):undefined,body:pending});remember(result);pending=null;writeStored(pendingKey(),null);await showOrder()}catch(err){if([400,409].includes(err.status)){pending=null;writeStored(pendingKey(),null);await catalog()}throw err}finally{submitting=false;b.disabled=false}})};document.querySelectorAll('form[data-lot]').forEach(f=>{const qtyInput=f.elements.qty;qtyInput.addEventListener('input',()=>{const qty=Number(qtyInput.value);f.querySelector('output').textContent=qtyInput.validity.valid&&Number.isSafeInteger(qty)?money(Number(f.dataset.price)*qty):'—'});f.onsubmit=e=>{e.preventDefault();safe(async()=>{if(submitting)return;const b=f.querySelector('button'),qty=Number(new FormData(f).get('qty')),lotId=f.dataset.lot;submitting=true;b.disabled=true;try{if(pending&&(pending.lotId!==lotId||pending.qty!==qty))throw Error('Recupera primero la solicitud pendiente con el mismo producto y cantidad.');if(!pending){const attempt={lotId,qty,requestKey:makeKey()};if(!writeStored(pendingKey(),attempt))throw Error('Activa el almacenamiento del navegador para poder recuperar la reserva.');pending=attempt}const result=await api('/orders',{method:'POST',token:mode==='pey'?new FormData(f).get('pilot'):undefined,body:pending});remember(result);pending=null;writeStored(pendingKey(),null);if(screen==='client')await showOrder()}catch(e){if([400,409].includes(e.status)){pending=null;writeStored(pendingKey(),null)}if(pending&&screen==='client')await catalog().catch(()=>{});throw e}finally{submitting=false;b.disabled=false}})};})}
async function showOrder(quiet=false){screen='order';nav('client');const epoch=++viewEpoch;const current=order;const o=await api('/orders/'+current.id,{token:current.token});if(epoch!==viewEpoch)return;visibleExpiry=o.status==='pending'?o.expires:0;const expiredByClock=o.status==='pending'&&Date.now()>=o.expires;const key=[o.id,o.status,expiredByClock,!!o.qr_image].join(':');if(quiet&&key===lastOrderKey)return;lastOrderKey=key;$('view').innerHTML=`<button class="alt" id="back">Volver al catálogo</button><p></p><section class="card"><div class="row"><span class="tag">${esc(statusLabel(o.status))}</span><span class="muted">#${esc(o.id.slice(0,8))}</span></div><h1>${o.status==='paid'?'Reserva confirmada':o.status==='delivered'?'Pedido entregado':o.status==='review'?'Cobro en revisión':o.status==='expired'?'Reserva vencida':o.status==='cancelled'?'Reserva cancelada':expiredByClock?'Cobro vencido · en revisión':o.status==='creating'?'Preparando cobro':'Paga con CoDi'}</h1><div class="metric">${money(o.amount)}</div><p>${o.qty} unidades</p>${o.status==='pending'?`<p class="muted">Vence: ${new Date(o.expires).toLocaleString('es-MX')}</p>`:''}${expiredByClock?'<p class="expired">No realices otro pago. Consulta el estado y espera confirmación del comercio.</p>':''}${o.status==='expired'?'<p class="expired">Tu reserva venció y la capacidad se liberó. Regresa al catálogo para iniciar otra.</p>':''}${o.status==='pending'&&!expiredByClock?(mode==='demo'?'<p class="notice">Simulación local: no se realizará un cargo.</p><button id="simulate">Simular confirmación</button>':o.qr_image&&/^[A-Za-z0-9+/=]+$/.test(o.qr_image)?`<img alt="QR CoDi generado por Pey" src="data:image/png;base64,${o.qr_image}"><p>Escanea desde tu app bancaria compatible. No repitas el pago.</p>`:'<p>QR no disponible. No realices pagos adicionales.</p>'):' '}${mode==='demo'&&['creating','pending','review'].includes(o.status)&&!expiredByClock?'<p><button class="alt" id="cancel-order">Cancelar reserva sin pagar</button></p>':''}${o.status==='cancelled'?'<p class="notice">La reserva se canceló y las unidades están disponibles nuevamente.</p>':''}${o.code?`<div class="notice pickup-code">Código de recogida: <strong>${esc(o.code)}</strong><p>Muestra este código únicamente al comercio al recibir tu pedido.</p></div>`:''}<p><button class="alt" id="refresh">Actualizar estado</button></p></section>`;bind('back',catalog);bind('refresh',showOrder);for(const [id,action] of [['cancel-order','cancel'],['simulate','simulate']]){
 const button=$(id);
 if(button)bind(id,lockAction(button,async()=>{
  if(action==='cancel'&&!confirm('¿Cancelar esta reserva sin pagar?'))return;
  const current=order;
  try{
   await api('/orders/'+current.id+'/'+action,{method:'POST',token:current.token});
  }catch(error){
   if(!error.status&&screen==='order'&&order?.id===current.id){
    try{await showOrder();return}catch{}
   }
   throw error;
  }
  if(screen==='order'&&order?.id===current.id)await showOrder();
 }));
}}
function lotFormState(form,attempt){
  form.querySelector('button').textContent=attempt?'Recuperar publicación':'Publicar';
  for(const k of ['name','pickup','price','cost','capacity','usual']){
    const input=form.elements.namedItem(k);
    input.readOnly=!!attempt;
    if(attempt)input.value=['price','cost'].includes(k)?attempt[k]/100:attempt[k];
  }
}
async function dashboard(){screen='business';nav('business');const epoch=++viewEpoch;if(!merchant&&!rehearsal){$('view').innerHTML='<section class="card"><h1>Acceso comercial</h1><form id="login"><p class="muted">Accede con la credencial de tu comercio. La sesión caduca automáticamente.</p><label>Token de comercio<input name="token" type="password" autocomplete="current-password" required></label><button>Entrar</button></form></section>';$('login').onsubmit=e=>{e.preventDefault();const form=e.target,button=form.querySelector('button'),credential=new FormData(form).get('token');button.disabled=true;safe(async()=>{try{const session=await api('/business/login',{method:'POST',body:{credential}});merchant=session.token;form.reset();if(screen==='business')await dashboard()}catch(err){merchant='';throw err}finally{button.disabled=false}})};return}const d=await api('/business',{token:merchant});if(epoch!==viewEpoch)return;const paid=d.orders.filter(o=>['paid','delivered'].includes(o.status)),open=d.lots.filter(l=>!l.closed),awaiting=d.orders.filter(o=>o.status==='paid'),pendingOrders=d.orders.filter(o=>['pending','creating','review'].includes(o.status));$('view').innerHTML=`<section class="card hero"><small>NEXA BUSINESS · PANEL COMERCIAL</small><h1>Tu negocio en control</h1><div class="metric">${money(paid.reduce((s,o)=>s+o.amount,0))}</div><p>Ventas confirmadas · ${paid.length} pedidos</p><span class="pill">${mode==='demo'?'Datos de demostración':'Piloto CoDi · datos bancarios de prueba real'}</span></section><div class="overview-grid"><article><span>Lotes abiertos</span><strong>${open.length}</strong></article><article><span>Por entregar</span><strong>${awaiting.length}</strong></article><article><span>En espera de pago o revisión</span><strong>${pendingOrders.length}</strong></article></div><div class="business-nav" aria-label="Secciones del panel"><button class="alt" data-jump="intelligence">Inteligencia</button><button class="alt" data-jump="impact">Impacto</button><button class="alt" data-jump="publish">Publicar</button><button class="alt" data-jump="orders">Pedidos</button><button class="alt" data-jump="payments">Pagos</button></div><h2 id="intelligence">Inteligencia de producción</h2><div class="grid">${d.lots.map(l=>`<article class="card"><h3>${esc(l.name)}</h3><div class="metric">${l.recommendation} piezas</div><p>Producción sugerida · ${l.prediction.samples?l.prediction.samples+' lotes observados':'sin historial'}</p><p>Pagadas: ${l.paid} · Reservadas: ${l.held}</p><div class="forecast-track" role="img" aria-label="${l.paid} piezas pagadas de ${l.recommendation} recomendadas"><span style="width:${l.recommendation?100*l.paid/l.recommendation:0}%"></span></div><p class="muted forecast-caption">${l.paid} confirmadas · ${Math.max(0,l.recommendation-l.paid)} estimadas</p><p class="muted">Reducción potencial frente al habitual: ${Math.max(0,l.usual-l.recommendation)} piezas.</p></article>`).join('')}</div><p class="muted">Pronóstico explicable: promedio de ventas sin reserva de hasta 7 lotes cerrados del mismo producto. Sin historial, estimación inicial del 15% adicional. No es IA entrenada.</p><section class="card" id="impact"><div class="row"><h2>Impacto observado</h2><button class="alt" id="impact-download">Descargar reporte CSV</button></div><div class="grid"><div><span class="muted">Lotes cerrados</span><div class="metric">${d.impact.closedLots}</div></div><div><span class="muted">Merma registrada</span><div class="metric">${d.impact.waste} pzas.</div></div><div><span class="muted">Costo de merma</span><div class="metric">${money(d.impact.observedWasteCost)}</div></div></div><p>Producción registrada: ${d.impact.produced} · Ventas registradas: ${d.impact.sold}. Diferencia vs. producción habitual declarada: ${d.impact.habitualDifference} piezas. No equivale a ahorro comprobado.</p>${d.results.map(r=>`<p>${esc(r.name)} · ${r.produced} producidas · ${r.sold} vendidas · ${r.waste} merma</p>`).join('')}${d.lots.filter(l=>!l.closed).map(l=>`<form data-close="${l.id}"><h3>Cerrar ${esc(l.name)}</h3><label>Producción real<input name="produced" type="number" min="0" max="${l.capacity}" required></label><label>Ventas sin reserva<input name="walkin" type="number" min="0" max="${l.capacity}" required></label><label>Merma real (piezas)<input name="waste" type="number" min="0" max="${l.capacity}" required></label><button>Registrar cierre definitivo</button></form>`).join('')}</section><section class="card" id="publish"><h2>Publicar lote</h2><form id="lot">${[['name','Producto','text'],['price','Precio (MXN)','number'],['cost','Costo (MXN)','number'],['capacity','Capacidad','number'],['usual','Producción habitual','number'],['pickup','Horario de recogida','text']].map(([n,l,t])=>`<label>${l}<input name="${n}" type="${t}" ${t==='number'?'min="0" step="'+(['price','cost'].includes(n)?'.01':'1')+'"':''} required></label>`).join('')}<button>Publicar</button></form></section><section class="card" id="orders"><h2>Pedidos</h2><label for="order-filter">Filtrar pedidos</label><select id="order-filter"><option value="all">Todos</option><option value="paid">Por entregar</option><option value="pending">Pendientes de pago</option><option value="review">En revisión</option><option value="delivered">Entregados</option><option value="cancelled">Cancelados</option><option value="expired">Vencidos</option></select><p id="no-filter-orders" hidden>No hay pedidos en este estado.</p>${d.orders.map(o=>`<div class="order-row" data-state="${esc(o.status)}"><b>${esc(o.product||o.id.slice(0,8))}</b> <span class="muted">#${esc(o.id.slice(0,8))}</span> · ${o.qty} piezas · ${money(o.amount)} · ${esc(statusLabel(o.status))}${mode==='pey'&&o.qr_id?`<p><button class="alt" data-reconcile-qr="${esc(o.qr_id)}">Conciliar este QR</button></p>`:''}${o.status==='paid'?`<form data-order="${o.id}"><label>Código de recogida<input name="code" inputmode="numeric" pattern="[0-9]{6}" required></label><button>Validar entrega</button></form>`:''}<hr></div>`).join('')||'Sin pedidos'}</section><section class="card" id="payments"><h2>Conciliación</h2><p class="muted">${d.transactions.filter(t=>t.disposition!=='accepted').length} movimientos requieren revisión. No equivalen a pedidos confirmados.</p>${mode==='pey'?'<form id="reconcile"><label>ID del QR asociado<input name="qrId" required maxlength="128"></label><button>Consultar transacciones en Pey</button></form>':''}${d.transactions.map(t=>`<p>${esc(t.id.slice(0,12))} · ${money(t.amount)} · ${esc(t.disposition)}</p>`).join('')||'Sin transacciones'}</section><button class="alt" id="reload">Actualizar panel</button> <button class="alt" id="logout">${rehearsal?'Volver a clientes':'Cerrar sesión comercial'}</button>`;document.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>$ (b.dataset.jump).scrollIntoView({block:'start',behavior:'instant'}));$('order-filter').onchange=e=>{let n=0;document.querySelectorAll('.order-row').forEach(r=>{r.hidden=e.target.value!=='all'&&r.dataset.state!==e.target.value;if(!r.hidden)n++});$('no-filter-orders').hidden=n>0};const lotForm=$('lot'),lotKey=pendingLotKey();
lotFormState(lotForm,readStored(lotKey,null));
const refreshHere=()=>screen==='business'&&epoch===viewEpoch?dashboard():undefined;
bindMutation(lotForm,async form=>{
  let draft=readStored(lotKey,null);
  if(!draft){
    draft=Object.fromEntries(new FormData(form));
    for(const k of ['price','cost'])draft[k]=Math.round(Number(draft[k])*100);
    for(const k of ['capacity','usual'])draft[k]=Number(draft[k]);
    draft.requestKey=makeKey();
    if(!writeStored(lotKey,draft))throw Error('Activa el almacenamiento del navegador para recuperar la publicación.');
  }
  lotFormState(form,draft);
  try{
    await api('/business/lots',{method:'POST',body:draft,token:merchant});
  }catch(error){
    if(error.status===400){writeStored(lotKey,null);lotFormState(form,null)}
    throw error;
  }
  writeStored(lotKey,null);lotFormState(form,null);form.reset();await refreshHere();
});
document.querySelectorAll('form[data-order]').forEach(form=>bindMutation(form,async f=>{
  await api('/business/deliver',{method:'POST',body:{id:f.dataset.order,code:new FormData(f).get('code')},token:merchant});
  await refreshHere();
}));
document.querySelectorAll('form[data-close]').forEach(form=>bindMutation(form,async f=>{
  const x=Object.fromEntries(new FormData(f));
  await api('/business/close-lot',{method:'POST',token:merchant,body:{id:f.dataset.close,produced:Number(x.produced),walkin:Number(x.walkin),waste:Number(x.waste)}});
  await refreshHere();
}));
document.querySelectorAll('[data-reconcile-qr]').forEach(b=>b.onclick=()=>safe(async()=>{b.disabled=true;try{await api('/business/reconcile',{method:'POST',token:merchant,body:{qrId:b.dataset.reconcileQr}});await dashboard()}finally{b.disabled=false}}));if($('reconcile'))$('reconcile').onsubmit=e=>{e.preventDefault();safe(async()=>{await api('/business/reconcile',{method:'POST',token:merchant,body:{qrId:new FormData(e.target).get('qrId')}});await dashboard()})};bind('impact-download',async()=>{const scope=rehearsal;
const {response,file}=await boundedRequest('/api/business/impact.csv',{headers:{...scopedHeader(scope),...(merchant?{Authorization:'Bearer '+merchant}:{})}},async response=>({response,file:response.ok?await response.blob():null}));
if(scope!==rehearsal)throw new DOMException('Cambio de sesión','AbortError');if(response.status===410)throw Error('Este ensayo terminó. Inicia uno nuevo para seguir.');if(response.status===401){merchant='';await dashboard();throw Error('Sesión comercial vencida')}if(!response.ok)throw Error('No se pudo obtener el reporte');const url=URL.createObjectURL(file);const link=document.createElement('a');link.href=url;link.download='nexa-impact.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)});bind('reload',dashboard);bind('logout',async()=>{if(merchant)await api('/business/logout',{method:'POST',token:merchant});merchant='';await catalog()})}
bind('client',()=>booted?catalog():boot());bind('business',()=>booted?dashboard():boot());function restoreOrders(){
  history=readStored(storageKey(),[]);
  if(!Array.isArray(history))history=[];
  history=history.filter(o=>o&&typeof o.id==='string'&&typeof o.token==='string');
  pending=readStored(pendingKey(),null);order=history[0]||null;
}
function refreshRehearsal(){
  $('rehearsal-tools').hidden=!juryAvailable;
  $('end-rehearsal').hidden=!rehearsal;
  $('start-rehearsal').textContent=rehearsal?'Nuevo ensayo':'Empezar ensayo';
  $('rehearsal-note').textContent=rehearsal
    ?'Ensayo privado de 20 minutos: al iniciar otro se borran tus datos de ejemplo.'
    :'Prueba la compra y el panel de negocio sin credenciales ni dinero real.';
  $('mode').textContent=rehearsal?'ENSAYO DEL JURADO · Sin dinero real'
    :mode==='demo'?'DEMO · Sin dinero real':'PILOTO PEY AUTORIZADO · Máximo una reserva de $0.01 MXN';
}
function setRehearsal(next){
  viewEpoch++;
  rehearsal=next;merchant='';lastOrderKey='';visibleExpiry=0;
  writeStored('nexa-rehearsal',next);
  writeStored('nexa-orders:rehearsal',[]);
  writeStored('nexa-pending:rehearsal',null);
  writeStored('nexa-lot-pending:rehearsal',null);
  restoreOrders();
  refreshRehearsal();
}
async function changeRehearsal(method){
  const begin=$('start-rehearsal'),end=$('end-rehearsal');
  if(begin.disabled||submitting)return;
  begin.disabled=end.disabled=true;
  try{
    const next=await api('/rehearsal',{method});
    setRehearsal(method==='POST'?next:null);
    await catalog();
  }finally{begin.disabled=end.disabled=false}
}
bind('start-rehearsal',()=>changeRehearsal('POST'));
bind('end-rehearsal',()=>changeRehearsal('DELETE'));
let starting=false,booted=false;
async function boot(){
  if(starting||booted)return;
  starting=true;
  await safe(async()=>{
    const health=await api('/health');
    mode=health.mode;
    juryAvailable=mode==='demo'&&health.jurySandbox===true;
    const saved=readStored('nexa-rehearsal',null);
    if(juryAvailable&&typeof saved?.token==='string'&&/^[a-f0-9]{64}$/.test(saved.token)){
      rehearsal=saved;
      try{await api('/rehearsal')}catch(error){
        if(error.status!==410)throw error;
        setRehearsal(null);
      }
    }else{rehearsal=null}
    restoreOrders();refreshRehearsal();
    await catalog();booted=true;
  });
  starting=false;$('retry-connection').hidden=booted;
}
$('retry-connection').addEventListener('click',boot);
boot();
window.addEventListener('offline',()=>{$('connection').hidden=false;if(screen==='order'){const image=$('view').querySelector('img');if(image)image.hidden=true;const simulate=$('simulate');if(simulate)simulate.disabled=true;lastOrderKey=''}});window.addEventListener('online',()=>{$('connection').hidden=true;if(screen==='order'&&order)safe(()=>showOrder());else if(!booted)boot();else if(screen==='client')safe(catalog)});$('connection').hidden=navigator.onLine;
setInterval(()=>{if(screen==='order'&&visibleExpiry&&Date.now()>=visibleExpiry)hideUnsafePayment()},1000);
let polling=false;setInterval(async()=>{if(screen!=='order'||!order||polling||document.hidden||!navigator.onLine)return;polling=true;try{await showOrder(true)}catch{hideUnsafePayment()}finally{polling=false}},5000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});


// Installation is optional; checkout works in the browser without it.
const installArea=$('install-area'),installButton=$('install-app'),installHelp=$('install-help');
const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const appleMobile=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const appleSafari=appleMobile&&/Safari/.test(navigator.userAgent)&&!/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
let installPrompt;
if(appleSafari&&!installed())installArea.hidden=false;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installPrompt=event;
  if(!installed())installArea.hidden=false;
});
installButton.addEventListener('click',async()=>{
  if(installPrompt){
    const prompt=installPrompt;
    installPrompt=undefined;
    installButton.disabled=true;
    try{await prompt.prompt();await prompt.userChoice}
    catch{if(!appleSafari)installHelp.textContent='También puedes instalar NEXA desde el menú de tu navegador.';installHelp.hidden=false;installButton.setAttribute('aria-expanded','true');return}
    finally{installButton.disabled=false}
    installArea.hidden=!appleSafari;
  }else{
    installHelp.hidden=!installHelp.hidden;
    installButton.setAttribute('aria-expanded',String(!installHelp.hidden));
  }
});
window.addEventListener('appinstalled',()=>{installPrompt=undefined;installArea.hidden=true});
