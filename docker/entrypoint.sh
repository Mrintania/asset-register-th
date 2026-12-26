#!/bin/sh
# Container start: address settings, database migrations, then the app.
set -eu
env_lines=$(node /app/cli.cjs address-env)
eval "$env_lines"
( cd /app/migrate && ./node_modules/.bin/prisma migrate deploy --schema ../prisma/schema.prisma )
# PDF_MAX_ROWS (src/lib/pdf/limits.ts) was measured with this heap cap.
exec node --max-old-space-size=384 /app/server.js
