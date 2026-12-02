# NEXA · Hackatón México 2026 · v0.1

Conecta. Cobra. Crece. Primer corte vertical ejecutable: catálogo → reserva → cobro → confirmación → recomendación → entrega. Prototipo previo preservado en `design/`; nueva interfaz conectada en `public/`.

## Ejecutar localmente
Node.js 22.13+ (SQLite integrado experimental en Node 22), sin dependencias externas.

```bash
cp .env.example .env
npm test
npm start
```
Abrir http://127.0.0.1:18300. En demo, reservar conchas, simular confirmación y copiar código de recogida. Cambiar a Negocio, verificar venta y recomendación, validar entrega. Datos persistentes en `data/demo.sqlite`; demo únicamente local, sin dinero real. No borrar la BD si quieres conservar datos.

## Pey: habilitación pendiente
Referencia oficial: https://docs.pey.mx/docs/api/create-qr/ , https://docs.pey.mx/docs/webhooks/codi/qr/ , https://docs.pey.mx/docs/webhooks/introduction/ , https://docs.pey.mx/docs/tutorials/getting-started/create-an-api-key/ .
Crear API key desde https://portal.pey.mx/ y vincular cuenta CoDi autorizada. Registrar webhook HTTPS `/api/webhooks/pey`; conservar secreto, API key y su ID en `.env` (no compartir por chat ni GitHub). La configuración `PAYMENT_MODE=pey` requiere las credenciales, además de un `MERCHANT_TOKEN` aleatorio de 32+ caracteres. Usa una base de datos independiente; no configurar `DB_PATH` compartida entre modos. No hay datos precargados en modo Pey: crear el lote desde Negocio. **No activar cobros reales ni exponer públicamente sin completar las medidas pendientes.** La documentación recomienda una prueba de $0.01 MXN en producción; obtener autorización antes. No se hicieron llamadas a Pey ni movimientos reales durante esta entrega.

El adaptador usa POST /codi/qr y solicita QR PNG, con expiración de 600 segundos; webhook verifica HMAC sobre cuerpo original, antigüedad, ID de API key, QR, importe y transacción. Un mismo QR puede pagarse varias veces: pagos extra, importes incorrectos o tardíos se registran para revisión, sin aumentar demanda. Reservas vencidas o de creación incierta no liberan inventario automáticamente: se mantiene el bloqueo conservador hasta implementar conciliación y recuperación. Si Pey crea el QR pero devuelve error, se requiere investigar manualmente. El webhook puede llegar antes de asociar el QR; reconciliación de eventos huérfanos está pendiente.

## Arquitectura y límites
Monolito modular Node.js ESM y SQLite como almacenamiento local para acelerar el prototipo; TypeScript, React, PostgreSQL y PM2 previstos para la siguiente fase (no implementados). Recomendación heurística `min(capacidad, ceil(pagados*1.15))`, sin entrenamiento ni resultados reales de impacto. No es una app multi-comercio ni PWA instalable todavía. Control de acceso comercial provisional por token; acceso a pedido por token aleatorio. No es seguridad de producción.

Pendientes antes de demo pública: autenticación real o entorno de demo aislado, límites de tráfico y reservas, recuperación de cobros inciertos, conciliación con API de transacciones, gestión de expiración, reembolsos/revisión de duplicados y pagos tardíos, verificación de firma con SDK oficial y validación en Pey, migración a PostgreSQL, pruebas UI móvil y accesibilidad, HTTPS y despliegue. Validar con negocio real y documentar impacto sin inventar métricas. No hay repositorio remoto ni despliegue en esta entrega.
