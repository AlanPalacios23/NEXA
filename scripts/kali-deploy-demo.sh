#!/usr/bin/env bash
# Installer for the NEXA demo only. Never start this script with sudo.
set -Eeuo pipefail
umask 077

die(){ printf 'NEXA: %s\n' "$*" >&2; exit 1; }
sha_ok(){ [[ ${1:-} =~ ^[a-f0-9]{40}$ ]]; }
cmd=${1:---plan}
target=${2:-}
(( $# <= 2 )) || die 'Demasiados argumentos.'
case "$cmd" in
  --plan|--apply) sha_ok "$target" || die "Uso: $0 $cmd SHA_DE_40_CARACTERES";;
  --rollback|--status) [[ -z "$target" ]] || die "$cmd no recibe un SHA.";;
  *) die 'Usa --plan SHA, --apply SHA, --status o --rollback.';;
esac
(( EUID != 0 )) || die 'Ejecuta con tu usuario normal, no con sudo.'
[[ -n ${HOME:-} && "$HOME" == /* && -d "$HOME" ]] || die 'HOME debe ser un directorio absoluto.'
for bin in git node npm pm2 flock; do command -v "$bin" >/dev/null || die "No se encontró $bin."; done
node -e 'const [m,n]=process.versions.node.split(".").map(Number); process.exit((m>22 || (m===22&&n>=13))?0:1)' || die 'Se requiere Node.js 22.13 o superior.'

home=$(cd -- "$HOME" && pwd -P)
root="$home/nexa-hackaton"
releases="$root/releases"
shared="$root/shared"
state="$root/release-state"
repo='https://github.com/AlanPalacios23/NEXA.git'
origin='http://127.0.0.1:18300'
app='nexa-hackaton'
if [[ "$cmd" == --plan ]]; then
  printf 'NEXA DEMO\nSHA=%s\nDIRECTORIO=%s\nPM2_HOME=%s/pm2\nESCUCHA=%s\nCOBROS_REALES=NO\nHTTPS=se configura aparte\n' "$target" "$root" "$root" "$origin"
  exit 0
fi

# Use a private PM2 namespace. Never stop, restart, or save the user's other services.
export PM2_HOME="$root/pm2"
unset HOST PORT PAYMENT_MODE PUBLIC_DEMO JURY_SANDBOX DB_PATH MERCHANT_TOKEN NODE_OPTIONS NODE_PATH NEXA_RELEASE_SHA
while IFS= read -r var; do
  if [[ "$var" == PEY_* ]]; then unset "$var"; fi
done < <(compgen -e)
[[ ! -L "$root" ]] || die 'El directorio de NEXA no puede ser un enlace.'
if [[ "$cmd" == --status && ! -d "$root" ]]; then die 'NEXA todavía no está instalado en este usuario.'; fi
mkdir -p -- "$root"
[[ -O "$root" ]] || die 'El directorio de NEXA no pertenece al usuario actual.'
[[ ! -L "$root/deploy.lock" && ! -L "$state" ]] || die 'La instalación contiene enlaces inesperados.'
exec 9>"$root/deploy.lock"
flock -n 9 || die 'Ya hay otra operación de NEXA en curso.'

current='' previous=''
if [[ -e "$state" ]]; then
  [[ -f "$state" && -O "$state" ]] || die 'Estado de despliegue inválido.'
  mapfile -t recorded < "$state"
  (( ${#recorded[@]} == 2 )) || die 'Estado incompleto.'
  current=${recorded[0]}; previous=${recorded[1]}
  sha_ok "$current" || die 'SHA activo inválido.'
  [[ -z "$previous" ]] || sha_ok "$previous" || die 'SHA anterior inválido.'
fi
check_dir(){
  [[ ! -L "$1" ]] || die "Directorio inesperado: $1"
  mkdir -p -- "$1"
  [[ -d "$1" && -O "$1" ]] || die "Directorio no administrado por este usuario: $1"
}
verify(){ (cd -- "$releases/$1" && node scripts/verify-demo.mjs "$origin" --jury "--sha=$1"); }
if [[ "$cmd" == --status ]]; then
  [[ -n "$current" ]] || die 'No hay una versión activa registrada.'
  printf 'SHA_ACTIVO=%s\nSHA_ANTERIOR=%s\n' "$current" "${previous:-ninguno}"
  verify "$current"
  exit
fi
for dir in "$releases" "$shared" "$shared/data" "$shared/backups" "$PM2_HOME"; do check_dir "$dir"; done
if [[ "$cmd" == --rollback ]]; then
  [[ -n "$previous" && "$previous" != "$current" ]] || die 'No hay versión anterior para volver.'
  target=$previous
fi

settings="$shared/.env"
[[ ! -L "$settings" ]] || die '.env no debe ser un enlace.'
if [[ ! -e "$settings" ]]; then
  [[ -z "$current" && ! -e "$shared/data/demo.sqlite" ]] || die 'Falta el .env de la instalación existente.'
  token=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')
  printf 'HOST=127.0.0.1\nPORT=18300\nPAYMENT_MODE=demo\nPUBLIC_DEMO=1\nJURY_SANDBOX=1\nMERCHANT_TOKEN=%s\n' "$token" > "$settings"
  unset token
fi
[[ -f "$settings" && -O "$settings" ]] || die '.env no pertenece al usuario actual.'
stage=''
cleanup(){ [[ -z "$stage" ]] || rm -rf -- "$stage"; }
trap cleanup EXIT
release="$releases/$target"
if [[ ! -e "$release" && "$cmd" == --apply ]]; then
  stage=$(mktemp -d "$releases/.staging.XXXXXX")
  git clone --quiet --branch release/v0.2 --single-branch --no-checkout -- "$repo" "$stage"
  git -C "$stage" merge-base --is-ancestor "$target" refs/remotes/origin/release/v0.2 || die 'El SHA no pertenece a release/v0.2.'
  git -C "$stage" checkout --quiet --detach "$target"
  ln -s -- "$settings" "$stage/.env"
  ln -s -- "$shared/data" "$stage/data"
  ln -s -- "$shared/backups" "$stage/backups"
  mv -T -- "$stage" "$release"
  stage=''
fi
check_release(){
  local path="$releases/$1"
  [[ -d "$path" && ! -L "$path" && -O "$path" ]] || die "No existe una copia administrada de $1."
  [[ $(git -C "$path" rev-parse HEAD) == "$1" ]] || die "SHA incorrecto en $path."
  [[ -z $(git -C "$path" status --porcelain --untracked-files=no) ]] || die "La versión $1 tiene cambios locales."
  [[ $(readlink "$path/.env") == "$settings" &&
     $(readlink "$path/data") == "$shared/data" &&
     $(readlink "$path/backups") == "$shared/backups" ]] || die 'No coinciden los enlaces de datos.'
}
check_release "$target"
[[ -z "$current" ]] || check_release "$current"
if [[ "$target" == "$current" ]] && verify "$target"; then
  printf 'SHA_ACTIVO=%s\nNo hay cambios que aplicar.\n' "$target"; exit 0
fi
(
  cd -- "$release"
  # Test put-away files and per-test databases; production-like settings are checked separately.
  npm test
  node --env-file=.env scripts/preflight-cli.mjs
  node --env-file=.env -e 'process.exit(process.env.JURY_SANDBOX==="1"?0:1)' || die 'Falta JURY_SANDBOX=1 en el .env.'
)
if [[ -e "$shared/data/demo.sqlite" ]]; then
  [[ -f "$shared/data/demo.sqlite" && ! -L "$shared/data/demo.sqlite" && -O "$shared/data/demo.sqlite" ]] || die 'La base demo no es un archivo administrado.'
  (cd -- "$release" && node scripts/backup-demo.mjs)
fi

port_free(){
  local result=0
  node -e '
    const s=require("node:net").createServer();
    s.once("error",error=>{process.exitCode=error.code==="EADDRINUSE"?1:2});
    s.listen({host:"127.0.0.1",port:18300,exclusive:true},()=>s.close());
  ' || result=$?
  case "$result" in
    0) return 0;;
    1) printf 'NEXA: puerto 18300 ocupado; no se detendrá otro proceso.\n' >&2;;
    *) printf 'NEXA: no se pudo comprobar el puerto.\n' >&2;;
  esac
  return 1
}
managed_cwd(){
  pm2 jlist 9>&- | node -e '
    let s=""; process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{
      const rows=JSON.parse(s).filter(a=>a.name==="nexa-hackaton");
      if(rows.length>1)process.exit(1);
      if(rows.length)process.stdout.write(rows[0].pm2_env.pm_cwd);
    });'
}
if [[ -z "$current" ]]; then port_free || die 'Instalación inicial bloqueada.'; fi
pm2 ping 9>&- >/dev/null || die 'No arrancó el PM2 dedicado.'
managed=$(managed_cwd) || die 'No se pudo verificar el proceso de NEXA en PM2.'
if [[ -n "$managed" ]]; then
  [[ -n "$current" && "$managed" == "$releases/$current" ]] || die 'PM2 ya tiene una instancia distinta; no se detuvo.'
  pm2 delete "$app" 9>&-
fi
port_free || die 'No se inició NEXA.'
start_release(){
  local sha=$1 attempt
  (cd -- "$releases/$sha" && NEXA_RELEASE_SHA="$sha" pm2 start ecosystem.config.cjs --only "$app" 9>&-) || return 1
  for attempt in {1..25}; do
    if verify "$sha" 2>/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
record(){
  local tmp
  tmp=$(mktemp "$root/.state.XXXXXX") || return 1
  printf '%s\n%s\n' "$1" "$2" > "$tmp" && mv -T -- "$tmp" "$state"
}
if start_release "$target"; then
  predecessor=$current
  if [[ "$target" == "$current" ]]; then predecessor=$previous; fi
  if record "$target" "$predecessor"; then
    printf 'SHA_ACTIVO=%s\nCOBROS_REALES=NO\nPENDIENTE: verificar HTTPS desde otra red.\n' "$target"
    exit 0
  fi
fi

printf 'NEXA: la versión nueva no pasó la verificación.\n' >&2
managed=$(managed_cwd) || die 'Comprueba PM2 antes de recuperar el servicio.'
if [[ "$managed" == "$release" ]]; then pm2 delete "$app" 9>&-; fi
if [[ -n "$current" && "$current" != "$target" ]] && port_free && start_release "$current"; then
  die "Reversión automática correcta. Sigue activo $current."
fi
die 'No se pudo recuperar una versión sana. Se conservó la base y el respaldo.'
