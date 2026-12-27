# syntax=docker/dockerfile:1

FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS bun
FROM node:26.15.1-bookworm-slim@sha256:7aca44a7e957ff8170d0ea1fcfdc4c5828cd31927abd829007d4e5b668ad207e AS base
WORKDIR /app
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

FROM base AS dependencies
COPY package.json bun.lock ./
COPY patches ./patches
RUN bun install --frozen-lockfile

FROM base AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN --mount=type=cache,id=firefly-next,target=/app/.next/cache npm run build
RUN set -eu; \
    cp -R /app/.next/static /app/.next/standalone/.next/static; \
    cp -R /app/public /app/.next/standalone/public; \
    mkdir -p /app/.next/standalone/scripts /out/node_modules /out/.next/cache; \
    cp /app/scripts/container-main.ts /app/.next/standalone/scripts/container-main.ts; \
    cd /app/.next/standalone; \
    set -- ./scripts/container-main.ts ./server.js --external sharp; \
    for s in .next/node_modules/sharp-*; do \
      [ -e "$s" ] || continue; \
      base=$(basename "$s"); \
      set -- "$@" --external "$base"; \
      ln -s sharp "/out/node_modules/$base"; \
    done; \
    set -f; \
    for f in $(find .next/server -name '*.js' | sort); do \
      set -- "$@" "$f"; \
    done; \
    set +f; \
    for pkg in sharp @img detect-libc semver; do \
      cp -RL "/app/.next/standalone/node_modules/$pkg" "/out/node_modules/$pkg"; \
    done; \
    bun build --compile --aot --trim \
      --aot-allow-code-from-disk \
      --no-compile-autoload-dotenv \
      --no-compile-autoload-bunfig \
      "$@" \
      --asset .next \
      --asset public \
      --asset node_modules/next/dist/compiled/@vercel/og \
      --outfile /out/firefly

FROM gcr.io/distroless/cc-debian12:nonroot@sha256:9dac0a79194e45a7da0158a9c6da57b217585af0786db3845d1f0ec1a0dd182f AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=7028 \
    HOSTNAME=0.0.0.0 \
    MALLOC_ARENA_MAX=2
COPY --from=builder /out/firefly ./firefly
COPY --from=builder /out/node_modules ./node_modules
COPY --from=builder --chown=65532:65532 /out/.next/cache ./.next/cache
USER 65532:65532
RUN ["/app/firefly", "--check-sharp"]
EXPOSE 7028
ENTRYPOINT ["/app/firefly"]
