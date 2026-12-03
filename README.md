# NEXA · Hackatón México 2026 · v0.2.0-rc.6

Conecta. Cobra. Crece. Plataforma de preventas e inteligencia comercial. Objetivo del concurso: convertir cobros CoDi confirmados en decisiones de producción.

## Demo local
Node.js 22.13+; SQLite integrado, sin dependencias externas.

```bash
cp .env.example .env
npm test
npm start
```
Abrir http://127.0.0.1:18300. Reservar conchas, simular el cobro (sin dinero), consultar el código de recogida; abrir Negocio e iniciar sesión con `local-demo-only` si no se configuró un token propio. Validar la entrega y consultar la recomendación. Los datos persisten en data/demo.sqlite. No publicar una demo con el token predeterminado, ni siquiera mediante túnel hacia localhost. Configurar un MERCHANT_TOKEN aleatorio de 32+ caracteres y controles de tráfico en el proxy.

## Cambios v0.2
- Caducidad de reservas simuladas y liberación de capacidad; las reservas Pey inciertas nunca se liberan solo por reloj local.
- Acceso comercial explícito, logout, token exigido en bind no local, límites globales de reservas y CSP básica.
- Estado de expiración, indicador de capacidad, contraste y panel comercial más claro.
- Pruebas de regresión de expiración, pago previo y reserva real incierta.
- Los cobros generales están bloqueados. El piloto restringido requiere autorización explícita y validación externa antes de activarse.

## Pendientes críticos para el jurado
Validar API y webhook con credenciales autorizadas, reconciliar transacciones tardías y duplicadas, prueba de $0.01 autorizada, PWA instalable, HTTPS, despliegue PM2, piloto de comercio y evidencia de impacto. SQLite y JavaScript se conservan para minimizar cambios durante el concurso; no es producción ni sistema multicomercio. El motor actual es una heurística (pagados + 15% con límite de capacidad), no IA entrenada. El prototipo anterior permanece en design/. No se han realizado movimientos reales.

Documentación de referencia: https://docs.pey.mx/ y https://portal.pey.mx/. Nunca compartir credenciales por chat o GitHub.

## Evidencia e inteligencia comercial
Cierra un lote desde Negocio después de resolver reservas y entregar pedidos pagados. Registra producción real, ventas sin reserva y merma real; los pedidos entregados se suman a las ventas. El cierre es definitivo, impide nuevas reservas y conserva observaciones. La recomendación para nuevos lotes del mismo nombre utiliza hasta siete observaciones de ventas sin reserva, o la heurística inicial si no existe historial. La comparación con producción habitual declarada es descriptiva, no causal. El modo demo solo genera evidencia simulada; registrar evidencia de un piloto real por separado.

## PWA y eventos de pago tempranos
Manifest, icono SVG y service worker network-only con pantalla sin conexión. La instalación depende de navegador/HTTPS y aún debe verificarse en Android e iOS; no se cachean respuestas de API. Si un webhook Pey válido llega antes de asociar el QR, se conserva únicamente su referencia de pedido, QR y fecha, y se concilia atómicamente cuando coinciden pedido y QR. No se recuperan automáticamente cobros de creación incierta sin QR conocido. Los cobros generales siguen bloqueados; el piloto restringido no se ha activado. Contrato de webhook: https://docs.pey.mx/docs/webhooks/codi/qr/ .

## Conciliación consultiva Pey (solo piloto autorizado)
`src/pey-reconcile.mjs` consulta GET /transaction/codi/qr/:id mediante Bearer, recorre páginas, valida estados, moneda e importes, y aplica únicamente transacciones pagadas al QR local. Usa el mismo control de duplicados. No autoriza liberar reservas por ausencia de pagos ni recuperar QR desconocidos. Se prueba con respuestas simuladas, sin credenciales ni movimientos bancarios. Referencia: https://docs.pey.mx/docs/api/get-co-di-qr-transactions/ .

## Preparación de despliegue
`ecosystem.config.cjs` para PM2, un proceso y SQLite local. Antes de publicar, configurar token comercial aleatorio de 32+ caracteres en .env, conservar PAYMENT_MODE=demo, proteger acceso con proxy/HTTPS, aplicar límites en proxy y respaldar data mediante un respaldo coherente de SQLite. Ejecutar npm test y `pm2 start ecosystem.config.cjs`; verificar /api/health localmente. No publicar el token ni habilitar cobros reales sin validación y autorización. No se ha desplegado aún.

## Piloto CoDi restringido (pendiente validación externa)
El código permite un único intento de reserva por base de datos piloto, de exactamente $0.01 MXN. La ejecución normal sigue en demo. El piloto requiere aprobación explícita `PEY_PILOT_APPROVAL=I_AUTHORIZE_ONE_CENT_PILOT`, API key y su ID, secreto webhook, cuenta bancaria autorizada `PEY_BANK_ACCOUNT_ID`, `MERCHANT_TOKEN` y `PEY_PILOT_TOKEN` aleatorios y distintos (32+ caracteres). No usar DB_PATH en modo Pey; la BD piloto es independiente. El operador debe comprobar la cuenta receptora y HTTPS antes de iniciar. El token piloto habilita la reserva en catálogo; el token comercial permite consultar QR asociado por /api/business/reconcile. No se reintenta crear QR ni se libera capacidad incierta; si no hay imagen, conservar el QR y conciliar, sin volver a pagar. No borrar la BD para reintentar. Un QR puede recibir pagos múltiples: requieren revisión humana. No se ha activado ni probado con dinero real. El entorno público demo exige PUBLIC_DEMO=1 y token propio. Referencias: https://docs.pey.mx/openapi.json y https://docs.pey.mx/docs/webhooks/codi/qr/ .

## Mejoras de experiencia y navegador
JavaScript separado en public/app.js, CSP sin scripts inline, estados de pedido en español y actualización automática del pedido cada cinco segundos mientras está visible. La interfaz oculta el QR después del vencimiento local sin declarar cancelado un cobro Pey; la confirmación sigue siendo del servidor. Navegación protegida contra respuestas fuera de orden. Pruebas visuales físicas aún pendientes.

## Separación persistente de modos
La base SQLite recibe una identidad permanente demo/pey al abrirse. Una instancia no puede abrir una base marcada para otro modo ni una base previa con pedidos/transacciones incompatibles. La migración es aditiva; respaldar antes de actualizar. CI verifica sintaxis de JavaScript público y entrega de los recursos PWA por HTTP.

## Reporte agregado de impacto
GET /api/business/impact.csv (acceso comercial) entrega un CSV de métricas agregadas para el jurado, con origen demo o piloto, sin registros individuales. El dinero se expresa en centavos MXN. La comparación con producción habitual declarada no representa un ahorro causal comprobado. No sustituye una validación de campo.

## Recuperación de reservas
El cliente conserva una clave aleatoria de 256 bits por intento en sessionStorage, separada por modo. El servidor registra solamente su hash asociado al pedido en SQLite; repetir la misma solicitud recupera el pedido original sin reservar capacidad o crear QR otra vez. La clave es una capacidad de acceso privada y no debe compartirse. Las solicitudes antiguas sin clave conservan compatibilidad. El historial local permite consultar hasta 20 pedidos de la sesión; no sustituye una cuenta de cliente ni recupera pedidos al cerrar la sesión del navegador.

## Cancelación segura y visualización del QR
Los clientes pueden cancelar una reserva demo sin pago confirmado utilizando su token de pedido. La operación libera capacidad y es idempotente; pedidos pagados o entregados no se cancelan. No se permite cancelar cobros Pey desde el cliente ni liberar su capacidad sin conciliación. El servidor deja de entregar imágenes QR tras el vencimiento o la confirmación, y la interfaz las oculta cuando se pierde la conexión. No equivale a revocar el QR bancario.

## Pulido UX
Total de compra visible antes de reservar (estimación visual; el servidor calcula el importe definitivo), recorrido de tres pasos, código de recogida destacado y accesos directos a secciones del panel comercial. Si falla una consulta del estado de pago se oculta el QR y se exige recuperar la conexión; al vencer se oculta localmente aunque el servidor no responda. Prueba Chromium comprueba total y navegación.

## Sesiones comerciales
POST /api/business/login intercambia la credencial configurada por una sesión aleatoria de ocho horas. Las rutas comerciales requieren el token de sesión, nunca la credencial maestra. POST /api/business/logout revoca la sesión. Los hashes de sesión viven en memoria y se descartan al reiniciar PM2; no se persisten en el navegador. Límite global de diez intentos inválidos por minuto y 32 sesiones simultáneas; usar protección de tráfico en el proxy. Sigue siendo una cuenta comercial única, no un sistema multiusuario.

## Publicación demo controlada
Consultar `docs/deploy-demo.md`. `npm run preflight:demo` valida modo, host, puerto, aislamiento, ausencia de credenciales Pey y permisos del archivo .env. `npm run backup:demo` genera un respaldo consistente con VACUUM INTO y quick_check; mantenerlo local, cifrado y fuera de GitHub. El procedimiento no activa el piloto bancario ni cambia servicios existentes.

## Recuperación de arranque y conciliación comercial
Al iniciar un único proceso NEXA, las reservas que quedaron en creación pasan a revisión. No se reenvía POST a Pey ni se libera capacidad de cobros bancarios inciertos. La demo expira normalmente. El panel comercial muestra el producto y permite conciliar el QR conocido desde cada pedido, sin mostrar tokens de cliente. Los movimientos no aceptados se cuentan por separado. QR desconocido sigue requiriendo revisión externa.

## Candidata RC6
La versión se obtiene de package.json y se reporta en /api/health y /api/ready. El modo PUBLIC_DEMO=1 ejecuta preflight al arrancar; PM2 permite finalizar solicitudes antes de detener el proceso. Consultar docs/release-candidate.md para criterios de aceptación. La etiqueta RC6 identifica una revisión candidata de código, no una certificación de producción ni una entrega al concurso.

## Instalación móvil y verificación de la demo
La PWA ofrece instalación cuando el navegador la admite y muestra los pasos en Safari para iOS. Sirve iconos PNG normales y adaptables. Sin internet no almacena pedidos, tokens ni datos de pago en la caché del service worker. `npm run verify:demo -- https://TU-HOST` comprueba la versión, disponibilidad e iconos sin escribir datos. La instalación real en iOS y Android sigue pendiente de verificación en dispositivos físicos.

## Ensayo aislado para el jurado
Activa `JURY_SANDBOX=1` en modo demo. En **Empezar ensayo** cada visitante recibe su propio inventario de prueba y puede completar la compra, entrega, cierre y reporte sin contraseña comercial ni dinero real. Los ensayos caducan a los 20 minutos, no modifican la base compartida y se descartan al reiniciar el proceso. **Nuevo ensayo** reinicia únicamente la sesión propia.

## Kali y PM2
Usa el [instalador de demo](docs/deploy-demo.md) fijando el SHA verificado. Deja datos y respaldos fuera de las versiones, usa un PM2 dedicado y recupera el último SHA sano si el nuevo no arranca. No modifica el túnel ni habilita Pey.

## Recuperación ante una respuesta perdida
Las reservas y publicaciones usan una clave de reintento guardada en la sesión del navegador. Si se pierde la respuesta, recupera la operación original en lugar de crear otra. Entregar con el mismo PIN o registrar el mismo cierre devuelve el resultado previo; un cierre con cifras distintas se rechaza. El navegador deja de esperar tras 12 segundos sin asumir que la operación se canceló.

## Verificación de PM2
CI ejecuta el despliegue con un adaptador rápido y también con PM2 6.0.13 real en Linux. La prueba real comprueba el reinicio automático y rechaza una instancia cuya respuesta no coincida con el SHA instalado. No publica la demo ni prueba Pey productivo.
