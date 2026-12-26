#!/usr/bin/env bash
# ติดตั้งระบบบริหารจัดการครุภัณฑ์ — รันครั้งเดียว ไม่มีคำถาม
# รันซ้ำได้: ไม่ทับ .env และไม่แตะข้อมูลเดิม
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

port_free() { ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
# pick_port <preferred> <first alternative>
pick_port() {
  local p=$1
  port_free "$p" || { p=$2; until port_free "$p"; do p=$((p + 1)); done; }
  printf '%s' "$p"
}
# random <length> <characters>
random() {
  local out=""
  while [ "${#out}" -lt "$1" ]; do out+=$(head -c 256 /dev/urandom | LC_ALL=C tr -dc "$2"); done
  printf '%s' "${out:0:$1}"
}

say "ติดตั้งระบบบริหารจัดการครุภัณฑ์ รุ่น $(cat VERSION 2>/dev/null)"
say ""
say "1) ตรวจเครื่อง"
check_docker
check_package .
VERSION=$(cat VERSION)
ok "Docker พร้อมใช้"
FREE_GB=$(df -Pk . | awk 'NR==2 {print int($4 / 1048576)}')
if [ "$FREE_GB" -lt 5 ]; then die "พื้นที่ดิสก์เหลือ ${FREE_GB} GB ต้องมีอย่างน้อย 5 GB"; fi
ok "พื้นที่ดิสก์ว่าง ${FREE_GB} GB"

if [ -f .env ]; then
  ok "ใช้ค่าเดิมใน .env"
  [ "$(env_get APP_VERSION)" = "$VERSION" ] || die "ติดตั้งรุ่น $(env_get APP_VERSION) ไว้แล้ว — ใช้ ./manage.sh upgrade เพื่อเปลี่ยนรุ่น"
else
  if docker volume inspect "${COMPOSE_PROJECT_NAME:-asset-register}_mysql" >/dev/null 2>&1; then
    die "พบฐานข้อมูลเดิมในเครื่อง แต่ไม่มีไฟล์ .env ที่ใช้เปิด — นำ .env เดิมมาไว้ในโฟลเดอร์นี้แล้วรันใหม่"
  fi
  HTTP=${HTTP_PORT:-$(pick_port 80 8080)}
  HTTPS=${HTTPS_PORT:-$(pick_port 443 8443)}
  if [ "$HTTP" != 80 ] || [ "$HTTPS" != 443 ]; then
    warn "ใช้พอร์ต $HTTP และ $HTTPS (ใบรับรองอัตโนมัติของแบบ “มีโดเมน” ต้องใช้พอร์ต 80 และ 443)"
  fi
  CODE=$(random 12 'A-HJ-NP-Z2-9')
  ( umask 077
    cat > .env.tmp <<EOF
# สำรองไฟล์นี้แยกไว้นอกเครื่อง: ถ้า AUTH_SECRET หาย ผู้ใช้ทุกคนต้องลงทะเบียน MFA ใหม่
# ค่าที่มีอักขระพิเศษให้ครอบด้วย '...' แก้แล้วรัน ./manage.sh restart
APP_VERSION=$VERSION
HTTP_PORT=$HTTP
HTTPS_PORT=$HTTPS
# 127.0.0.1 = รับเฉพาะ proxy หรือ Cloudflare Tunnel ที่อยู่ในเครื่องนี้
BIND_ADDR=${BIND_ADDR:-0.0.0.0}

DB_PASSWORD=$(random 32 'A-Za-z0-9')
DB_ROOT_PASSWORD=$(random 32 'A-Za-z0-9')
AUTH_SECRET=$(random 48 'A-Za-z0-9')
SETUP_CODE=${CODE:0:4}-${CODE:4:4}-${CODE:8:4}

# อีเมล (ไม่บังคับ) — ใช้ส่งลิงก์ตั้งรหัสผ่าน
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
MAIL_FROM=

# เข้าสู่ระบบด้วย Google (ไม่บังคับ)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_ALLOWED_DOMAIN=
EOF
  )
  mv .env.tmp .env
  ok "สร้างรหัสผ่านและกุญแจลับใน .env"
fi

say "2) โหลดโปรแกรม"
load_images .
ok "เรียบร้อย"

say "3) เริ่มระบบ (ครั้งแรกใช้เวลา 1–3 นาที)"
dc --progress quiet up -d || die "เริ่มระบบไม่สำเร็จ — ดูสาเหตุด้วย ./manage.sh logs"
wait_healthy "$VERSION" || die "ระบบยังไม่พร้อม — ดูสาเหตุด้วย ./manage.sh logs แล้วรัน ./install.sh ซ้ำได้"
ok "ระบบทำงานแล้ว"

URL=$(cli address)
if [ -z "$URL" ]; then
  IP=$(hostname -I 2>/dev/null | awk '{print $1}') || true
  PORT=$(env_get HTTP_PORT)
  if [ "$PORT" = 80 ]; then PORT=""; else PORT=":$PORT"; fi
  URL="http://${IP:-localhost}$PORT"
fi
say ""
say "────────────────────────────────────────"
if [ "$(cli setup-needed)" = yes ]; then
  say "  เปิดเบราว์เซอร์ไปที่   $URL"
  say "  รหัสติดตั้ง            $(env_get SETUP_CODE)"
  say ""
  say "  (ถ้าเครื่องนี้อยู่บนอินเทอร์เน็ต ให้ใช้ IP สาธารณะของเครื่องแทน)"
else
  say "  ระบบตั้งค่าเสร็จแล้ว เปิดที่   $URL"
fi
say "────────────────────────────────────────"
say "  สำรองไฟล์ .env ไว้นอกเครื่องด้วย · คำสั่งดูแลระบบ: ./manage.sh"
