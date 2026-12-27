# shellcheck shell=bash
# Shared by install.sh and manage.sh.

say()  { printf '%s\n' "$*"; }
ok()   { printf '  ✔ %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*" >&2; }
die()  { printf '\n✖ %s\n' "$*" >&2; exit 1; }

dc() { docker compose "$@"; }
cli() { dc exec -T app node /app/cli.cjs "$@"; }

check_docker() {
  command -v docker >/dev/null || die "ยังไม่ได้ติดตั้ง Docker — ติดตั้งตามข้อ 1 ใน README.md แล้วรันใหม่"
  docker info >/dev/null 2>&1 || die "ใช้งาน Docker ไม่ได้ — ตรวจว่า Docker ทำงานอยู่ หรือรันคำสั่งนี้ด้วย sudo"
  docker compose version >/dev/null 2>&1 || die "ไม่พบ Docker Compose รุ่น 2 — ติดตั้งแพ็กเกจ docker-compose-v2 (หรือ docker-compose-plugin) แล้วรันใหม่"
}

# check_package <dir>: complete, and built for this machine's processor
check_package() {
  local f
  for f in VERSION ARCH compose.yaml install.sh manage.sh lib.sh images/SHA256SUMS; do
    [ -f "$1/$f" ] || die "ชุดติดตั้งไม่ครบ: ไม่พบ $f"
  done
  local want have
  want=$(cat "$1/ARCH"); have=$(docker version --format '{{.Server.Arch}}')
  [ "$want" = "$have" ] || die "ชุดติดตั้งนี้สำหรับ $want แต่เครื่องนี้เป็น $have"
}

# load_images <dir>: images shipped in the package
load_images() {
  ( cd "$1/images" && if command -v sha256sum >/dev/null; then sha256sum -c --quiet SHA256SUMS; else shasum -a 256 -c --quiet SHA256SUMS; fi ) \
    || die "ไฟล์ในชุดติดตั้งเสียหาย กรุณาคัดลอกหรือดาวน์โหลดใหม่"
  local f
  for f in "$1"/images/*.tar.gz; do
    gunzip -c "$f" | docker load >/dev/null || die "โหลด $(basename "$f") ไม่สำเร็จ"
  done
}

env_get() { sed -n "s/^$1=//p" .env | tail -n 1; }

# newer <old> <new>: "~" sorts first, so 1.0.0-rc.1 comes before 1.0.0
newer() { [ "$(printf '%s\n%s\n' "$1" "$2" | tr - '~' | sort -V | tail -n 1)" = "$(printf '%s' "$2" | tr - '~')" ]; }

# wait_healthy <version> [seconds]: the app answers, reports that version and reaches the database
wait_healthy() {
  local version=$1 limit=${2:-300} start=$SECONDS id
  while [ $((SECONDS - start)) -lt "$limit" ]; do
    [ "$(cli health 2>/dev/null)" = "v$version" ] && return 0
    id=$(dc ps -aq app 2>/dev/null)
    # Restarting over and over: waiting longer won't help.
    [ -n "$id" ] && [ "$(docker inspect -f '{{.RestartCount}}' "$id")" -ge 4 ] && return 1
    sleep 2
  done
  return 1
}
