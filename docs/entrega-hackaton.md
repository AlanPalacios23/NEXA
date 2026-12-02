# Entrega de NEXA al Hackatón México 2026

Fuente: [reglas oficiales](https://hackatonmexico.com/reglas), secciones 5, 6, 8–10 y 18. Horarios de Ciudad de México.

- **10 de diciembre, 23:59:** crear NEXA en [el portal del concurso](https://pey.build/portal/projects) y vincular al equipo completo. La postulación no se ha verificado desde este repositorio.
- **12 de diciembre, 23:59:** enviar la entrega final. Debe incluir demo pública, video de hasta 3 minutos, descripción (máximo 500 palabras), instrucciones de prueba (máximo 1,000 palabras), integrantes y declaración de componentes previos y de terceros. Repositorio y presentación son opcionales.

## Texto para la postulación

NEXA ayuda a negocios locales a saber cuánto producir antes de preparar su siguiente lote. La clientela reserva por adelantado y paga con CoDi; una vez confirmada la transacción mediante el API de Pey, NEXA la cuenta como demanda pagada y habilita la entrega con PIN. El negocio registra producción, ventas y merma; NEXA aprende de esas observaciones con una regla estadística transparente para recomendar cantidades de producción. La versión de demostración también permite recorrer el producto sin dinero real. La validación del cobro productivo es un paso separado; no se atribuyen ahorros reales a los datos simulados.

## Lo que debe funcionar antes de enviar

1. Publicar y verificar la demo HTTPS según [la guía de despliegue](deploy-demo.md). Abrir desde otra red y sin cuenta de infraestructura. Activa el ensayo aislado para que el jurado use el panel sin contraseña de comercio. Nunca compartas una credencial del piloto.
2. Verificar en el portal de Pey que las credenciales productivas estén habilitadas y que la cuenta destino pertenezca al titular autorizado. La validación del proveedor puede tardar; comprobarla antes de grabar. No enviar secretos por chat, GitHub ni video.
3. Con autorización específica, usar un entorno y una base aislados para el piloto de MXN $0.01. Mantener el demo público en modo simulado. Comprobar que se genera el mensaje CoDi, que la transacción se confirma, que NEXA reacciona y que el resultado coincide con los registros de Pey y el banco. No reintentar un cobro incierto.
4. Grabar del QR generado por NEXA hasta la confirmación visible. Ocultar CLABE, datos del pagador, secretos y valores que permitan reutilizar el QR. Al mostrar la recomendación y el CSV, separar los datos sintetizados de los resultados de campo. Una simulación no sustituye la integración productiva exigida.
5. Verificar demo y video en incógnito y guardar el SHA exacto de la entrega. Mantener accesibles los materiales durante la evaluación.

## Guion de 2:45

- 0:00–0:20: el negocio no sabe cuánto preparar; mostrar catálogo y lote.
- 0:20–1:25: reservar, mostrar el QR productivo y la confirmación, y enseñar el cambio en demanda pagada.
- 1:25–2:10: explicar recomendación y entregar con PIN.
- 2:10–2:45: mostrar el cierre y explicar qué datos son reales y cuáles son ejemplos.

## Instrucciones para el jurado

En la URL de demo, selecciona **Empezar ensayo**, elige Conchas artesanales y reserva dos piezas. Pulsa **Simular confirmación**: no se mueve dinero. Copia tu PIN, abre **Negocio** y valida la recogida. Cierra el lote con 10 piezas producidas, 4 ventas sin reserva y 2 piezas de merma. En **Impacto** descarga el CSV. El ensayo no necesita credenciales y solo contiene datos de ejemplo. Pulsa **Nuevo ensayo** para volver a empezar. El video documenta de forma separada la integración productiva si el piloto fue completado y verificado.

## Declaración para revisar antes de enviar

Confirmar fechas de autoría del prototipo conservado en `design/` y de cada componente reutilizado antes de afirmar que se desarrolló durante el concurso. Declarar las herramientas y componentes de terceros aplicables, incluida la asistencia de IA usada para desarrollo; Node.js y SQLite son parte del entorno, y Playwright se usa para pruebas. No declarar como hecho un piloto, métrica o validación sin evidencia.
