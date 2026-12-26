#!/usr/bin/env bash
# คำสั่งดูแลระบบบริหารจัดการครุภัณฑ์
set -euo pipefail

usage() {
  cat <<'EOF'
วิธีใช้: ./manage.sh <คำสั่ง>

  status                        สถานะ รุ่น พื้นที่ดิสก์ และไฟล์สำรองล่าสุด
  backup                        สำรองฐานข้อมูลและรูปทันที แล้วคัดลอกมาไว้ใน ./backups
  import <ไฟล์สำรอง>             นำไฟล์สำรองเข้าระบบ แล้วกดกู้คืนที่หน้า “สำรองข้อมูล”
  upgrade <ไฟล์ .tar.gz>        เปลี่ยนรุ่น (สำรองก่อนเสมอ ไม่ผ่านแล้วกลับรุ่นเดิมให้เอง)
  reset-admin [ชื่อผู้ใช้]        ออกลิงก์ตั้งรหัสผ่านใหม่ให้ผู้ดูแลระบบ
  set-address <แบบ> <ที่อยู่>     แก้ที่อยู่เว็บ
      domain     asset.example.go.th   มีโดเมน เปิดสู่อินเทอร์เน็ต (HTTPS อัตโนมัติ)
      lan-https  192.168.1.10          เครือข่ายภายใน แบบเข้ารหัส
      lan-http   192.168.1.10          เครือข่ายภายใน ไม่เข้ารหัส
      proxy      asset.example.go.th   มี reverse proxy หรือ Cloudflare Tunnel อยู่แล้ว
  ca-cert                       คัดลอกใบรับรองของแบบ lan-https ไว้ติดตั้งที่เครื่องผู้ใช้
  logs [app|mysql|caddy]        ดูบันทึกการทำงาน (Ctrl+C เพื่อออก)
  restart                       เริ่มระบบใหม่ เช่น หลังแก้ .env
EOF
}

# In the mysql container, as the application's own account.
in_mysql() { dc exec -T mysql sh -c "export MYSQL_PWD=\$MYSQL_PASSWORD; $1"; }

set_version() {
  sed "s/^APP_VERSION=.*/APP_VERSION=$1/" .env > .env.tmp
  chmod 600 .env.tmp
  mv .env.tmp .env
}

cmd_status() {
  say "รุ่น $(env_get APP_VERSION)"
  local v url
  if v=$(cli health 2>/dev/null); then ok "ทำงานปกติ ($v)"; else warn "แอปไม่ตอบ — ดู ./manage.sh logs app"; fi
  url=$(cli address 2>/dev/null) || url=""
  say "ที่อยู่เว็บ: ${url:-ยังไม่ได้ตั้ง}"
  dc ps -a --format 'table {{.Service}}\t{{.Status}}'
  say "พื้นที่ดิสก์ว่าง: $(df -Ph . | awk 'NR==2 {print $4 " จาก " $2}')"
  say "ไฟล์สำรองล่าสุดในระบบ:"
  dc exec -T app sh -c 'ls -t /data/backups/*.tar.gz 2>/dev/null | head -n 3 | xargs -r ls -lht' 2>/dev/null | awk '{print "  " $NF " (" $5 ")"}' || true
}

cmd_backup() {
  local file
  file=$(cli backup) || die "สำรองไม่สำเร็จ"
  mkdir -p backups && chmod 700 backups
  dc cp "app:$file" backups/ >/dev/null 2>&1 || die "สำรองแล้วแต่คัดลอกออกมาไม่ได้ (ไฟล์อยู่ในระบบ: $file)"
  chmod 600 "backups/$(basename "$file")"
  ok "backups/$(basename "$file")"
  say "คัดลอกไฟล์นี้และ .env ไปเก็บนอกเครื่องด้วย"
}

cmd_import() {
  [ -f "${1:-}" ] || die "ระบุไฟล์สำรอง เช่น ./manage.sh import backups/ชื่อไฟล์.tar.gz"
  local name
  name=$(cli import < "$1") || die "นำเข้าไม่สำเร็จ"
  ok "นำเข้าแล้ว — เปิดหน้า “สำรองข้อมูล” แล้วกดกู้คืนที่ $name"
}

FILES="VERSION ARCH compose.yaml install.sh manage.sh lib.sh README.md"

# put_files <from>: replaced by rename, because this very script is one of them
put_files() {
  local f
  for f in $FILES; do
    [ -f "$1/$f" ] || continue
    cp -p "$1/$f" "./$f.new"
    mv -f "./$f.new" "./$f"
  done
}

cmd_upgrade() {
  [ -f "${1:-}" ] || die "ระบุไฟล์ชุดติดตั้งรุ่นใหม่ เช่น ./manage.sh upgrade asset-register-1.2.0.tar.gz"
  local old new work pkg dump f
  old=$(env_get APP_VERSION)
  work=$(mktemp -d "${TMPDIR:-/tmp}/asset-register.XXXXXX")
  # shellcheck disable=SC2064
  trap "rm -rf '$work'" EXIT
  tar -xzf "$1" -C "$work" || die "แตกไฟล์ไม่สำเร็จ ไฟล์อาจเสียหาย"
  pkg="$work/asset-register"
  check_package "$pkg"
  new=$(cat "$pkg/VERSION")
  [ "$new" != "$old" ] || die "ใช้รุ่น $old อยู่แล้ว"
  [ "$(printf '%s\n%s\n' "$old" "$new" | sort -V | tail -n 1)" = "$new" ] || die "รุ่น $new เก่ากว่ารุ่นที่ใช้อยู่ ($old)"
  docker image inspect "asset-register-th:$old" >/dev/null 2>&1 || die "ไม่พบโปรแกรมรุ่นเดิม ($old) ในเครื่อง จึงกลับรุ่นเดิมไม่ได้"
  in_mysql 'mysqladmin ping -h 127.0.0.1 -u$MYSQL_USER --silent' >/dev/null || die "ฐานข้อมูลไม่ทำงาน — รัน ./manage.sh restart ก่อน"

  say "อัปเกรด $old → $new"
  load_images "$pkg"
  ok "โหลดรุ่นใหม่แล้ว"

  # Stopped from here on, so nothing saved after the dump can be lost.
  dc stop app >/dev/null 2>&1
  mkdir -p upgrade-backups && chmod 700 upgrade-backups
  dump="upgrade-backups/before-$new-$(date +%Y%m%d-%H%M%S).sql.gz"
  ( umask 077; in_mysql 'mysqldump --single-transaction --no-tablespaces --hex-blob -u$MYSQL_USER $MYSQL_DATABASE' | gzip > "$dump" ) || true
  if ! gunzip -c "$dump" 2>/dev/null | tail -n 1 | grep 'Dump completed' >/dev/null; then
    dc start app >/dev/null 2>&1
    die "สำรองฐานข้อมูลไม่สำเร็จ จึงยังไม่เปลี่ยนรุ่น (ระบบกลับมาทำงานด้วยรุ่นเดิม)"
  fi
  ok "สำรองฐานข้อมูลไว้ที่ $dump"

  mkdir "$work/old"
  for f in $FILES; do if [ -f "$f" ]; then cp -p "$f" "$work/old/"; fi; done
  put_files "$pkg"
  set_version "$new"
  say "  กำลังเริ่มรุ่นใหม่..."
  if dc up -d --quiet-pull >/dev/null 2>&1 && wait_healthy "$new" "${UPGRADE_WAIT:-900}"; then
    ok "อัปเกรดเป็นรุ่น $new เรียบร้อย"
    return
  fi

  warn "รุ่น $new เริ่มไม่ได้ — กำลังกลับเป็นรุ่น $old"
  dc logs --tail 40 app > "upgrade-backups/failed-$new.log" 2>&1 || true
  dc stop app >/dev/null 2>&1 || true
  put_files "$work/old"
  set_version "$old"
  dc up -d --wait mysql >/dev/null 2>&1 || true
  # The new version may have changed tables halfway: put back exactly what was dumped.
  if in_mysql 'mysql -u$MYSQL_USER -e "DROP DATABASE $MYSQL_DATABASE; CREATE DATABASE $MYSQL_DATABASE CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"' \
    && gunzip -c "$dump" | in_mysql 'mysql --default-character-set=utf8mb4 -u$MYSQL_USER $MYSQL_DATABASE' \
    && dc up -d >/dev/null 2>&1 && wait_healthy "$old"; then
    die "อัปเกรดไม่สำเร็จ กลับมาใช้รุ่น $old พร้อมฐานข้อมูลเดิมแล้ว (สาเหตุ: upgrade-backups/failed-$new.log)"
  fi
  die "กลับรุ่นเดิมไม่สำเร็จ — ข้อมูลก่อนอัปเกรดอยู่ครบใน $dump อย่าลบไฟล์นี้ แล้วติดต่อผู้พัฒนา"
}

cmd_set_address() {
  [ $# -eq 2 ] || { usage; exit 1; }
  local url
  # Works even when the app can't start.
  url=$(dc run --rm --no-deps -T --entrypoint node app /app/cli.cjs set-address "$1" "$2") || exit 1
  dc up -d --force-recreate --no-deps app >/dev/null 2>&1
  wait_healthy "$(env_get APP_VERSION)" || die "ตั้งที่อยู่แล้ว แต่แอปยังไม่พร้อม — ดู ./manage.sh logs app"
  ok "ที่อยู่เว็บคือ $url"
  [ "$1" != lan-http ] || warn "แบบนี้รหัสผ่านไม่ถูกเข้ารหัสระหว่างทาง และสแกน QR ด้วยกล้องไม่ได้"
  [ "$1" != lan-https ] || say "ติดตั้งใบรับรองที่เครื่องผู้ใช้เพื่อไม่ให้เบราว์เซอร์เตือน: ./manage.sh ca-cert"
}

cmd_ca_cert() {
  dc cp caddy:/data/caddy/pki/authorities/local/root.crt ./asset-register-ca.crt >/dev/null 2>&1 \
    || die "ยังไม่มีใบรับรอง — ใช้ได้เฉพาะเมื่อตั้งที่อยู่แบบ lan-https แล้ว"
  chmod 644 asset-register-ca.crt
  ok "asset-register-ca.crt — ติดตั้งเป็น Trusted Root ที่เครื่องผู้ใช้"
}

main() {
  cd "$(dirname "$0")"
  . ./lib.sh
  local command=${1:-help}
  [ $# -eq 0 ] || shift
  case "$command" in help | -h | --help) usage; return ;; esac
  check_docker
  [ -f .env ] || die "ยังไม่ได้ติดตั้ง — รัน ./install.sh ก่อน"
  case "$command" in
    status) cmd_status ;;
    backup) cmd_backup ;;
    import) cmd_import "$@" ;;
    upgrade) cmd_upgrade "$@" ;;
    reset-admin) cli reset-admin "$@" ;;
    set-address) cmd_set_address "$@" ;;
    ca-cert) cmd_ca_cert ;;
    logs) dc logs --tail 200 -f "$@" ;;
    restart)
      dc up -d --force-recreate >/dev/null 2>&1 || die "เริ่มระบบไม่สำเร็จ — ดู ./manage.sh logs"
      wait_healthy "$(env_get APP_VERSION)" || die "แอปยังไม่พร้อม — ดู ./manage.sh logs app"
      ok "ระบบทำงานแล้ว" ;;
    *) usage; exit 1 ;;
  esac
}

# On one line: bash reads scripts as it runs them, and an upgrade replaces this file.
main "$@"; exit
