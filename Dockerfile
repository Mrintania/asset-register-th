FROM node:22-bookworm-slim AS base
# Prisma picks its engine by the installed OpenSSL version.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1

FROM base AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG APP_VERSION=dev
ENV NEXT_PUBLIC_APP_VERSION=$APP_VERSION
RUN npm run build \
 && npx esbuild docker/cli.ts --bundle --platform=node --target=node22 --format=cjs --conditions=react-server \
      --external:@prisma/client --external:sharp --outfile=/out/cli.cjs \
 && node scripts/migrate-bundle.mjs /out/migrate \
 && mv .next/standalone /out/app \
 && mv .next/static /out/app/.next/static \
 && cd /out/app && rm -rf src tests docs scripts docker installer public \
 && cp -r /src/public public

FROM base
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/data/uploads BACKUP_DIR=/data/backups WEB_CONFIG_DIR=/data/web
ARG APP_VERSION=dev
ENV NEXT_PUBLIC_APP_VERSION=$APP_VERSION
WORKDIR /app
COPY --from=build /out/app ./
COPY --from=build /out/cli.cjs ./cli.cjs
COPY --from=build /out/migrate ./migrate
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma/migrations ./prisma/migrations
COPY docker/entrypoint.sh ./entrypoint.sh
# New volumes copy this ownership. The app can write its data, not its code.
RUN mkdir -p /data/uploads /data/backups /data/web .next/cache && chown -R node:node /data .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=6s --start-period=60s --retries=3 CMD ["node", "/app/cli.cjs", "health"]
ENTRYPOINT ["/app/entrypoint.sh"]
