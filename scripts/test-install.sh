#!/usr/bin/env bash
# Installs a package from dist/ for real on this machine, under its own Compose
# project, and checks install, addresses, backup, upgrade and failed upgrade.
# Removes only what it created.
#
#   scripts/test-install.sh dist/asset-register-<version>-<arch>-offline.tar.gz
set -euo pipefail
PACKAGE=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
export COMPOSE_PROJECT_NAME=asset-register-check BIND_ADDR=127.0.0.1 HTTP_PORT=${HTTP_PORT:-18080} HTTPS_PORT=${HTTPS_PORT:-18443}
WORK=$(mktemp -d)
D="$WORK/asset-register"
cleanup() {
  code=$?
  if [ "$code" != 0 ] && [ -f "$D/.env" ]; then ( cd "$D" && docker compose logs --tail 60 ) || true; fi
  if [ -f "$D/.env" ]; then ( cd "$D" && docker compose down -v --remove-orphans ) >/dev/null 2>&1 || true; fi
  docker image rm asset-register-th:98.0.0 asset-register-th:99.0.0 >/dev/null 2>&1 || true
  rm -rf "$WORK"
  exit "$code"
}
trap cleanup EXIT

step() { printf '\n== %s\n' "$*"; }
fail() { printf 'FAILED: %s\n' "$*" >&2; exit 1; }
expect() { [ "$2" = "$3" ] || fail "$1: expected '$3', got '$2'"; echo "ok  $1"; }
status() { curl -sk -o /dev/null -w '%{http_code} %{redirect_url}' "$@"; }
sql() { docker compose exec -T mysql sh -c 'MYSQL_PWD=$MYSQL_PASSWORD mysql --default-character-set=utf8mb4 -N -u$MYSQL_USER $MYSQL_DATABASE' <<<"$1"; }
sums() { if command -v sha256sum >/dev/null; then sha256sum ./*.tar.gz; else shasum -a 256 ./*.tar.gz; fi > SHA256SUMS; }

step "install"
tar -xzf "$PACKAGE" -C "$WORK"
cd "$D"
VERSION=$(cat VERSION)
./install.sh | tee "$WORK/out"
grep -q "$(sed -n 's/^SETUP_CODE=//p' .env)" "$WORK/out" || fail "setup code not shown"
expect ".env readable only by its owner" "$(ls -l .env | cut -c1-10)" "-rw-------"
HTTP="http://127.0.0.1:$HTTP_PORT"
expect "first page leads to setup" "$(status "$HTTP/")" "307 $HTTP/setup"
expect "setup opens" "$(status "$HTTP/setup")" "200 "
expect "database not reachable from outside" "$(docker compose port mysql 3306 2>/dev/null | grep -c ':[1-9]' || true)" 0

step "run install.sh again"
before=$(cksum .env)
./install.sh >/dev/null
expect ".env unchanged" "$(cksum .env)" "$before"

step "addresses"
if ./manage.sh set-address domain 'x.com { respond' 2>/dev/null; then fail "bad address accepted"; fi
echo "ok  bad address refused"
if ./manage.sh set-address domain asset.example.test 2>/dev/null; then fail "domain accepted on ports $HTTP_PORT/$HTTPS_PORT"; fi
echo "ok  domain refused without ports 80 and 443"
# No real certificate here, but Caddy must accept what the app writes for every kind of address.
for a in "domain asset.example.test" "lan-https 10.0.0.5" "lan-http 10.0.0.5" "proxy asset.example.test"; do
  # shellcheck disable=SC2086
  docker compose run --rm --no-deps -T -e WEB_CONFIG_DIR=/tmp -e PUBLIC_HTTP_PORT=80 -e PUBLIC_HTTPS_PORT=443 --entrypoint sh app \
    -c 'node /app/cli.cjs set-address "$1" "$2" >&2 && cat /tmp/Caddyfile' sh $a 2>/dev/null > "$WORK/Caddyfile"
  grep -q reverse_proxy "$WORK/Caddyfile" || fail "no Caddyfile for $a"
  docker compose exec -T caddy sh -c 'cat > /tmp/Caddyfile && caddy validate --config /tmp/Caddyfile --adapter caddyfile' < "$WORK/Caddyfile" >"$WORK/caddy.log" 2>&1 || { cat "$WORK/caddy.log"; fail "Caddy refuses the file for $a"; }
  echo "ok  Caddy accepts $a"
done
# Caddy polls its file about once a second.
./manage.sh set-address lan-http 127.0.0.1; sleep 3
expect "http" "$(status "$HTTP/")" "307 $HTTP/setup"
expect "http, other name" "$(status -H 'Host: other.example' "$HTTP/x?a=1")" "302 $HTTP/x?a=1"
./manage.sh set-address lan-https 127.0.0.1; sleep 3
HTTPS="https://127.0.0.1:$HTTPS_PORT"
expect "https" "$(status "$HTTPS/")" "307 $HTTPS/setup"
expect "http leads to https" "$(status "$HTTP/a")" "302 $HTTPS/a"
./manage.sh ca-cert
expect "certificate is valid with the exported root" "$(curl -s --cacert asset-register-ca.crt -o /dev/null -w '%{http_code}' "$HTTPS/setup")" 200
./manage.sh set-address proxy asset.example.go.th; sleep 3
# The app's own redirects carry no host, so they stay on whatever address the proxy serves.
proxied() { curl -s -o /dev/null -D - -H 'Host: asset.example.go.th' "$HTTP$1" | tr -d '\r' | awk 'NR==1 {c=$2} tolower($1)=="location:" {l=$2} END {print c, l}'; }
expect "behind a proxy" "$(proxied /)" "307 /setup"

step "backup"
sql "INSERT INTO asset_settings (\`key\`, value) VALUES ('installCheck', 'ข้อมูลเดิม')" || fail "insert"
./manage.sh backup
tar -tzf backups/*.tar.gz >/dev/null
./manage.sh import backups/*.tar.gz
expect "import keeps every byte" "$(docker compose exec -T app sh -c 'cat /data/backups/*-upload.tar.gz' | cksum)" "$(cat backups/*.tar.gz | cksum)"
./manage.sh status

# fake <version> <Dockerfile line>...: a package holding a changed copy of the image
fake() {
  local v=$1; shift
  mkdir -p "$WORK/$v"
  tar -xzf "$PACKAGE" -C "$WORK/$v"
  { echo "FROM asset-register-th:$VERSION"; echo "USER root"; printf '%s\n' "$@"; echo "USER node"; } | docker build -q -t "asset-register-th:$v" - >/dev/null
  ( cd "$WORK/$v/asset-register/images" && rm -f ./*.tar.gz && docker save "asset-register-th:$v" | gzip -1 > app.tar.gz && sums )
  echo "$v" > "$WORK/$v/asset-register/VERSION"
  tar -C "$WORK/$v" -czf "$WORK/$v.tar.gz" asset-register
  rm -rf "${WORK:?}/$v"
}

step "reset-admin"
sql "INSERT INTO users (id, username, displayName, role, passwordHash, updatedAt) VALUES ('check', 'check', 'Check', 'ADMIN', '!', NOW())" || fail "insert admin"
link=$(./manage.sh reset-admin | grep -o 'https://.*')
expect "link uses the site's address" "${link%%\?*}" "https://asset.example.go.th/reset-password"
curl -s -H 'Host: asset.example.go.th' "$HTTP/reset-password?${link#*\?}" | grep -q 'name="password"' || fail "link does not open the form"
echo "ok  link opens the password form"
sql "DELETE FROM users WHERE id = 'check'"

step "upgrade"
( . ./lib.sh; newer 1.0.0-rc.1 1.0.0 && newer 0.7.0 1.0.0-rc.1 && ! newer 1.0.0 1.0.0-rc.2 ) || fail "version order"
echo "ok  release candidates come before their release"
fake 98.0.0 "RUN grep -rlF 'v$VERSION' /app/.next /app/server.js | xargs sed -i 's/v$VERSION/v98.0.0/g'"
./manage.sh upgrade "$WORK/98.0.0.tar.gz"
expect "new version runs" "$(docker compose exec -T app node /app/cli.cjs health)" v98.0.0
expect "data kept" "$(sql "SELECT value FROM asset_settings WHERE \`key\`='installCheck'")" "ข้อมูลเดิม"
expect "address kept" "$(docker compose exec -T app node /app/cli.cjs address)" "https://asset.example.go.th"

step "failed upgrade"
# Damages data, adds a table, says so, then can't start.
BREAK='const{PrismaClient}=require("@prisma/client");const p=new PrismaClient();(async()=>{await p.$executeRawUnsafe("UPDATE asset_settings SET value=1");await p.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS half_done (id INT)");console.log("DAMAGED")})().finally(()=>process.exit(1))'
fake 99.0.0 "RUN echo $(printf '%s' "$BREAK" | base64 | tr -d '\n') | base64 -d > /app/break.cjs && printf '#!/bin/sh\\nexec node /app/break.cjs\\n' > /app/entrypoint.sh"
sums_before=$(cksum compose.yaml manage.sh lib.sh VERSION)
if ./manage.sh upgrade "$WORK/99.0.0.tar.gz"; then fail "broken version accepted"; fi
grep -q DAMAGED upgrade-backups/failed-99.0.0.log || fail "the broken version never touched the data, so this proves nothing"
expect "old version runs" "$(docker compose exec -T app node /app/cli.cjs health)" v98.0.0
expect "data put back" "$(sql "SELECT value FROM asset_settings WHERE \`key\`='installCheck'")" "ข้อมูลเดิม"
expect "its table is gone" "$(sql "SHOW TABLES LIKE 'half_done'")" ""
expect "files put back" "$(cksum compose.yaml manage.sh lib.sh VERSION)" "$sums_before"
if ./manage.sh upgrade "$PACKAGE" 2>/dev/null; then fail "downgrade accepted"; fi
echo "ok  downgrade refused"

printf '\nAll install checks passed\n'
