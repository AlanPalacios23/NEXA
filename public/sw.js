// Network-only for API and HTML. Never cache orders, tokens, or payment data.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>NEXA sin conexión</title><h1>NEXA sin conexión</h1><p>Conéctate a internet para consultar pedidos y pagos. No repitas un cobro.</p><p><a href="/">Volver a intentar</a></p></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})))}});
