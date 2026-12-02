# Publicar NEXA demo con PM2 y HTTPS

Requisitos: Node.js 22.13+, PM2, un directorio dedicado al checkout, puerto local 18300 libre, y acceso autorizado al proxy. No usar este procedimiento para el piloto bancario.

1. Revisar y aprobar el SHA exacto del PR; hacer checkout de ese SHA en el directorio dedicado. No tocar otros proyectos.
2. Crear .env local con permisos 600, PAYMENT_MODE=demo, PUBLIC_DEMO=1, HOST=127.0.0.1, PORT=18300 y MERCHANT_TOKEN aleatorio de al menos 32 caracteres. Configurar `JURY_SANDBOX=1` para que cualquier visitante pueda ejecutar un ensayo separado. No incluir variables PEY_. No publicar secretos.
3. Ejecutar npm test y npm run preflight:demo. Si ya existe data/demo.sqlite, ejecutar npm run backup:demo y conservar el respaldo privado, cifrado y separado del servidor cuando sea posible.
4. Verificar que 18300 está libre o corresponde exclusivamente a NEXA. Iniciar con pm2 start ecosystem.config.cjs; para actualizar una instancia propia usar pm2 restart nexa-hackaton --update-env. No detener otros procesos.
5. Ejecutar `npm run verify:demo -- --jury` (omite `--jury` si no activaste el ensayo): verifica que la versión activa sea la del checkout, que la base esté lista, que los cobros reales estén desactivados y que se sirvan los recursos PWA. Validar flujo completo con una reserva simulada.
6. Configurar un hostname HTTPS dedicado hacia 127.0.0.1:18300. Aplicar límites de tráfico y proteger el acceso si se comparte con un jurado. No exponer el puerto directamente. Desde otra red, repetir `npm run verify:demo -- https://TU-HOST --jury` (si el proxy requiere autenticación, verificar tras iniciar sesión en el navegador). Recorrer la demo e instalarla en Safari/iOS y Chrome/Android físicos. En cada uno: comprobar nombre e icono, apertura independiente, aviso sin conexión y recuperación sin repetir la reserva.
7. Guardar el SHA probado y la configuración de proxy. Solo después ejecutar pm2 save si corresponde.

## Recuperación
Si falla una actualización, detener únicamente nexa-hackaton y volver al SHA anterior probado. No restablecer datos si no hace falta. Si una migración requiere restauración, conservar primero la base actual y sus archivos WAL/SHM con el proceso detenido; restaurar una copia verificada de la base demo, sin reutilizar WAL/SHM de otra copia. Reiniciar y comprobar modo, integridad y flujo. No utilizar estos pasos sobre la base piloto de Pey.

El respaldo local se excluye de Git. No se ha ejecutado este procedimiento en un servidor real.

El ensayo dura hasta 20 minutos y vive en memoria. No usa el inventario compartido, no requiere el token comercial y no sobrevive a reinicios del proceso. No lo actives en el piloto Pey.
