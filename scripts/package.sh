#!/usr/bin/env bash
# Build the image and the install packages in dist/:
#   asset-register-<version>-<arch>.tar.gz          MySQL and Caddy are downloaded when installing
#   asset-register-<version>-<arch>-offline.tar.gz  everything included
#
#   scripts/package.sh            both
#   scripts/package.sh online     only the first
set -euo pipefail
cd "$(dirname "$0")/.."
KIND=${1:-all}
VERSION=$(node -p 'require("./package.json").version')
ARCH=$(docker version --format '{{.Server.Arch}}')
OUT="$PWD/dist"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
PKG="$WORK/asset-register"

docker build -t "asset-register-th:$VERSION" --build-arg "APP_VERSION=v$VERSION" .
mkdir -p "$PKG/images" "$OUT"
cp installer/compose.yaml installer/install.sh installer/manage.sh installer/lib.sh installer/README.md "$PKG/"
chmod 755 "$PKG/install.sh" "$PKG/manage.sh"
echo "$VERSION" > "$PKG/VERSION"
echo "$ARCH" > "$PKG/ARCH"

sums() { ( cd "$PKG/images" && shasum -a 256 ./*.tar.gz > SHA256SUMS ); }
pack() { tar -C "$WORK" -cf - asset-register | gzip -1 > "$OUT/$1"; echo "dist/$1"; }

docker save "asset-register-th:$VERSION" | gzip > "$PKG/images/app.tar.gz"
sums
pack "asset-register-$VERSION-$ARCH.tar.gz"
if [ "$KIND" = all ]; then
  BASE=$(grep -oE '(mysql|caddy):[0-9a-z.-]+$' installer/compose.yaml)
  for i in $BASE; do docker image inspect "$i" >/dev/null 2>&1 || docker pull -q "$i"; done
  # shellcheck disable=SC2086
  docker save $BASE | gzip > "$PKG/images/base.tar.gz"
  sums
  pack "asset-register-$VERSION-$ARCH-offline.tar.gz"
fi
( cd "$OUT" && shasum -a 256 "asset-register-$VERSION-$ARCH"*.tar.gz > "asset-register-$VERSION-$ARCH.sha256" )
