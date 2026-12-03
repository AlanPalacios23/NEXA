# Publicar la demo de NEXA en Kali con PM2

Usa tu usuario normal, sin `sudo`, y Node.js 22.13+, npm, Git, PM2, Bash y flock. El instalador usa únicamente `~/nexa-hackaton`: versiones en `releases/`, configuración y SQLite en `shared/` y un PM2 privado en `pm2/`. No modifica otras apps, reglas de red ni Cloudflare. Si ocupaste el puerto 18300 o ya tienes una instalación manual, no migres ni detengas nada automáticamente: resuelve el conflicto primero.

## Preparar y aplicar

1. Copia el SHA completo de la candidata cuyo CI esté en verde. Clona una copia de referencia separada de los servicios instalados:
   ```bash
   git clone --branch release/v0.2 --single-branch https://github.com/AlanPalacios23/NEXA.git ~/nexa-deploy-source
   cd ~/nexa-deploy-source
   SHA=PEGA_EL_SHA_VERIFICADO
   git checkout --detach "$SHA"
   bash scripts/kali-deploy-demo.sh --plan "$SHA"
   ```
2. Si la ruta y el puerto coinciden con lo planeado, instala la candidata:
   ```bash
   bash scripts/kali-deploy-demo.sh --apply "$SHA"
   bash scripts/kali-deploy-demo.sh --status
   ```
   El instalador se limita al modo demo y crea una credencial comercial aleatoria local en `~/nexa-hackaton/shared/.env`, con permisos privados. No copies ese archivo al repositorio o al chat. El panel del ensayo no requiere esa credencial. El instalador conserva el último SHA sano, hace un respaldo SQLite consistente antes de actualizar y confirma el SHA exacto, la preparación de la base y que los cobros reales están apagados.

## Publicar y comprobar HTTPS

- Configura solo un hostname dedicado de NEXA en tu túnel o proxy, apuntando a `http://127.0.0.1:18300`. No abras el puerto a Internet ni cambies las rutas de otros servicios. Conserva el encabezado `X-NEXA-Rehearsal` al reenviar peticiones y no caches las rutas de NEXA. Aplica límites de tráfico apropiados.
- Desde otra red, ejecuta `npm run verify:demo -- https://TU-HOST --jury --sha="$SHA"` desde el checkout de ese SHA. Abre la URL sin cuenta de infraestructura y prueba **Empezar ensayo** hasta el CSV. En Android e iOS físicos, comprueba instalación, apertura independiente y recuperación al perder conexión.
- Los ensayos duran hasta 20 minutos, viven en memoria y no sobreviven reinicios. No modifican el inventario compartido. El piloto bancario requiere un entorno y una base separados; este instalador no lo prepara ni habilita.
- El instalador no configura el arranque automático al reiniciar Kali. Cualquier servicio de arranque debe usar solo este `PM2_HOME`.

## Recuperación

```bash
cd ~/nexa-deploy-source
bash scripts/kali-deploy-demo.sh --rollback
bash scripts/kali-deploy-demo.sh --status
PM2_HOME="$HOME/nexa-hackaton/pm2" pm2 logs nexa-hackaton --lines 40 --nostream
```

La reversión de código no restaura la base automáticamente. Si necesitas restaurarla, primero detén solo NEXA en su PM2 dedicado, conserva la base actual junto a sus archivos WAL/SHM y restaura una copia verificada. No reutilices los WAL/SHM de otra base. Los respaldos son locales y privados: conserva también una copia cifrada fuera del servidor. No uses esta guía en el entorno de Pey.

CI verifica instalación, actualización, respaldo, conflicto de puerto y reversión. Incluye una prueba con PM2 real en Linux y recuperación automática del proceso NEXA. Aún debes verificar tu instancia y el acceso HTTPS en el Kali de destino.
