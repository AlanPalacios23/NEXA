# NEXA v0.2.0-rc.6 — Criterios de aceptación

## Revisión técnica
- Node 22 y 24: todas las pruebas unitarias y HTTP pasan.
- Chromium: recorrido compra, recuperación tras pérdida de respuesta, pago simulado, entrega, cierre y CSV.
- Respaldo demo consistente con SQLite WAL y quick_check; base piloto rechazada.
- Arranque: recupera reservas interrumpidas sin repetir cobros Pey.
- /api/health y /api/ready reportan versión, modo y disponibilidad.
- No mezclar datos demo/piloto, no publicar secretos, no reutilizar QR incierto.

- PWA: iconos PNG para iOS y Android, modo sin conexión sin guardar pedidos, regreso al catálogo tras recuperar internet. Verificación de la demo publicada mediante GET, sin crear pedidos ni contactar a Pey.

- Dos sesiones de ensayo independientes recorren compra, pago simulado, PIN, cierre y CSV. Reiniciar un ensayo no borra otra sesión ni la demo persistente.

- Instalador Kali con PM2 dedicado, respaldo, comprobación de SHA activo y reversión. CI prueba el instalador con adaptador y con PM2 real en Linux, incluido reinicio automático y rechazo de un SHA incorrecto.

- El navegador pierde respuestas ya procesadas de reserva, pago simulado, entrega, cierre y publicación: el flujo se recupera sin duplicar registros.

## Validación externa (pendiente de evidencia)
- SHA exacto de CI, URL HTTPS y verificación desde una red externa.
- Android e iOS físicos: instalación, teclado, navegación, lectura y reconexión.
- Pey: cuenta y credenciales autorizadas, webhook registrado, prueba restringida de un centavo y conciliación bancaria. Si no hay evidencia, presentar el pago como simulación.
- Comercio: consentimiento, producción habitual declarada, producción y ventas observadas, merma real y costos. No confundir piloto bancario con impacto de campo.
- Confirmar bases, plazos y requisitos de envío en el portal del concurso.

## Ensayo de demo (datos sintéticos, solo modo demo)
1. Entrar como negocio con credencial local, crear un lote de un producto de prueba. Ejemplo: capacidad 80 piezas, producción habitual 100, precio $25, costo $10.
2. Como cliente, reservar 2 piezas; confirmar en modo simulado. Mostrar el total de $50 y el cambio de demanda pagada.
3. Volver a negocio, verificar demanda y recomendación. Entregar mediante el PIN de ese pedido.
4. Cerrar el lote con producción 10, ventas sin reserva 4 y merma 2. Quedan 2 piezas no vendidas ni clasificadas como merma; no deben contabilizarse automáticamente como desperdicio.
5. Mostrar CSV: 10 producidas, 6 vendidas, 2 merma, $20 de costo de merma. Si existen lotes anteriores, el reporte es agregado y los totales incluirán esos lotes.
6. Publicar otro lote del mismo nombre para mostrar cómo el historial alimenta la estimación. Etiquetar los datos como simulados en video y presentación.

## Decisión de lanzamiento
No declarar RC aprobada hasta revisar el resultado de CI del SHA final. No habilitar el piloto real por el simple hecho de que CI pase. No fusionar ni desplegar automáticamente.
