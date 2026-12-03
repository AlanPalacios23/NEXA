#!/usr/bin/env bash
# Integration fixture: real Git, Node, HTTP and SQLite. Runs with PM2 or an adapter.
set -Eeuo pipefail
repo=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
mode=${1:---adapter}
case "$mode" in
  --adapter) ;;
  --real-pm2) command -v pm2 >/dev/null || { echo 'Se necesita PM2 instalado.' >&2; exit 1; };;
  *) echo 'Uso: bash e2e/kali-deploy.sh [--adapter|--real-pm2]' >&2; exit 1;;
esac
work=$(mktemp -d)
pm2_home="$work/test-home/nexa-hackaton/pm2"
cleanup(){
  local result=$?
  if (( result != 0 )); then
    for log in "$work/"*.log "$pm2_home/logs/"*.log; do
      if [[ -f "$log" ]]; then printf '\n--- %s ---\n' "${log##*/}" >&2; tail -40 "$log" >&2; fi
    done
  fi
  if [[ "$mode" == --real-pm2 && -s "$pm2_home/pm2.pid" ]]; then
    PM2_HOME="$pm2_home" pm2 kill >/dev/null 2>&1 || true
  fi
  if [[ -f "$work/test-home/nexa-hackaton/pm2/fixture.pid" ]]; then
    kill "$(cat "$work/test-home/nexa-hackaton/pm2/fixture.pid")" 2>/dev/null || true
  fi
  [[ -z ${foreign_pid:-} ]] || kill "$foreign_pid" 2>/dev/null || true
  rm -rf -- "$work"
}
trap cleanup EXIT
port_free(){ node -e 'const s=require("node:net").createServer();s.once("error",()=>process.exitCode=1);s.listen(18300,"127.0.0.1",()=>s.close());'; }
port_free || { echo 'La prueba requiere el puerto 18300 libre.' >&2; exit 1; }
mkdir "$work/remote" "$work/bin" "$work/test-home"
cp -R -- "$repo/package.json" "$repo/.gitignore" "$repo/ecosystem.config.cjs" "$repo/src" "$repo/public" "$repo/scripts" "$repo/test" "$work/remote/"
git -C "$work/remote" init -qb release/v0.2
git -C "$work/remote" config user.email test@example.invalid
git -C "$work/remote" config user.name NEXA-test
commit() {
  (cd "$work/remote"
  node -e 'const fs=require("node:fs");const p=require("./package.json");p.version=process.argv[1];fs.writeFileSync("package.json",JSON.stringify(p,null,2)+"\n")' "$1"
  git add .; git commit -qm "$1"; git rev-parse HEAD)
}
first=$(commit 0.2.0-test-a)
second=$(commit 0.2.0-test-b)
# Simulate a release that starts but reports the wrong running commit.
sed -i "s/NEXA_RELEASE_SHA:process.env.NEXA_RELEASE_SHA/NEXA_RELEASE_SHA:'0000000000000000000000000000000000000000'/" "$work/remote/ecosystem.config.cjs"
grep -q '0000000000000000000000000000000000000000' "$work/remote/ecosystem.config.cjs"
broken=$(commit 0.2.0-test-fail)
if [[ "$mode" == --adapter ]]; then
cat > "$work/bin/pm2"  <<'PM2'
#!/usr/bin/env bash
set -Eeuo pipefail
case "$1" in
 ping) ;;
 jlist)
   if [[ -f "$PM2_HOME/fixture.cwd" ]]; then
      node -e 'console.log(JSON.stringify([{name:"nexa-hackaton",pm2_env:{pm_cwd:process.argv[1]}}]))' "$(cat "$PM2_HOME/fixture.cwd")"
   else printf '[]\n'; fi;;
 start)
   if [[ $(node -p 'require("./package.json").version') == *test-fail ]]; then exit 7; fi
   printf '%s' "$PWD" > "$PM2_HOME/fixture.cwd"
   node --env-file=.env src/server.mjs </dev/null >"$PM2_HOME/server.log" 2>&1 &
   echo "$!" > "$PM2_HOME/fixture.pid";;
 delete)
   [[ "$2" == nexa-hackaton ]]
   kill "$(cat "$PM2_HOME/fixture.pid")" 2>/dev/null || true
   for i in {1..20}; do
     if node -e 'const s=require("node:net").createServer();s.once("error",()=>process.exitCode=1);s.listen(18300,"127.0.0.1",()=>s.close());'; then break; fi
     sleep .1
   done
   rm -- "$PM2_HOME/fixture.cwd" "$PM2_HOME/fixture.pid";;
 *) exit 2;;
esac
PM2
chmod +x "$work/bin/pm2"
fi
export PATH="$work/bin:$PATH" HOME="$work/test-home"
export npm_config_cache="$work/cache"
export GIT_CONFIG_COUNT=1 GIT_CONFIG_VALUE_0=https://github.com/AlanPalacios23/NEXA.git
export GIT_CONFIG_KEY_0="url.file://$work/remote.insteadOf"
deploy(){ bash "$repo/scripts/kali-deploy-demo.sh" "$@"; }
deploy --plan "$first" | grep '^COBROS_REALES=NO$'
[[ ! -e "$HOME/nexa-hackaton" ]]
node -e 'require("node:net").createServer().listen(18300,"127.0.0.1",()=>console.log("READY"))' >"$work/foreign.log" &
foreign_pid=$!
for i in {1..20}; do grep -q READY "$work/foreign.log" && break; kill -0 "$foreign_pid"; sleep .1; done
if deploy --apply "$first" >"$work/occupied.log" 2>&1; then echo 'Debió rechazar el puerto ocupado.' >&2; exit 1; fi
grep -q 'puerto 18300 ocupado' "$work/occupied.log"
kill -0 "$foreign_pid"; kill "$foreign_pid"; wait "$foreign_pid" || true; foreign_pid=''
deploy --apply "$first" >"$work/first.log" 2>&1
deploy --status | grep "$first"
# Persist a synthetic purchase across the release switch, then verify the same ID.
node --input-type=module - "$work/order.json" <<'JS'
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const origin='http://127.0.0.1:18300';
const [lot]=await (await fetch(origin+'/api/lots')).json();
const created=await fetch(origin+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lotId:lot.id,qty:2})});
assert.equal(created.status,201);
const order=await created.json();
const paid=await fetch(origin+'/api/orders/'+order.id+'/simulate',{method:'POST',headers:{Authorization:'Bearer '+order.token}});
assert.equal((await paid.json()).status,'paid');
writeFileSync(process.argv[2],JSON.stringify(order),{mode:0o600});
JS

deploy --apply "$second" >"$work/second.log" 2>&1
deploy --status | grep "$second"
node --input-type=module - "$work/order.json" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {id,token}=JSON.parse(readFileSync(process.argv[2],'utf8'));
const res=await fetch('http://127.0.0.1:18300/api/orders/'+id,{headers:{Authorization:'Bearer '+token}});
assert.equal(res.status,200);
assert.equal((await res.json()).status,'paid');
JS

if [[ "$mode" == --real-pm2 ]]; then
  test_pid(){
    PM2_HOME="$pm2_home" pm2 jlist | node -e '
      let input="";process.stdin.on("data",c=>input+=c);process.stdin.on("end",()=>{
        const app=JSON.parse(input).find(row=>row.name==="nexa-hackaton"&&row.pm2_env.status==="online");
        if(!app||!Number.isSafeInteger(app.pid)||app.pid<=1)process.exit(1);
        console.log(app.pid);
      })'
  }
  before=$(test_pid)
  kill -TERM "$before"
  recovered=0
  for i in {1..15}; do
    after=$(test_pid 2>/dev/null) || after=''
    if [[ -n "$after" && "$after" != "$before" ]] && deploy --status >/dev/null 2>&1; then recovered=1; break; fi
    sleep 1
  done
  [[ "$recovered" == 1 ]] || { echo 'PM2 no recuperó NEXA tras terminar el proceso de prueba.' >&2; exit 1; }
  echo 'PM2 real: reinicio automático verificado.'
fi
find "$HOME/nexa-hackaton/shared/backups" -name '*.sqlite' | grep .
if deploy --apply "$broken" >"$work/broken.log" 2>&1; then echo 'Debió rechazar el SHA no sano.' >&2; exit 1; fi
grep -q 'Reversión automática correcta' "$work/broken.log"
deploy --status | grep "SHA_ACTIVO=$second"
deploy --rollback >"$work/rollback.log" 2>&1
deploy --status | grep "SHA_ACTIVO=$first"
printf 'NEXA Kali deployment PASS (%s): plan, puerto ocupado, instalación, actualización, respaldo y reversión.\n' "$mode"
