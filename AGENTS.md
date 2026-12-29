# Firefly

Blog & admin platform on Next.js (standalone Node), D1 Worker (`worker/`), and R2 media (`lizheng.blog`).
Docs: [README](README.md) · [Docs](docs/README.md) · [Arch](docs/03-architecture.md) · [Dev](docs/31-development.md) · [Quality](docs/22-quality-system.md) · [jp2](docs/35-jp2-migration.md) · [Retro](Retrospective.md)

## Commands & Pitfalls

- Install root & `worker/` (`--frozen-lockfile`); `.mise.toml` pins toolchain (gates fail on Bun drift).
- Worker (`worker/cloudflare.config.ts`, `cf@1.0.0` + `@cloudflare/vite-plugin@2.0.0`): run `bun run dev` (`cf dev --mode dev -- --host 127.0.0.1 --port 8787 --strictPort`), `bun run cf:typegen` (`cf workers types`), `bun run build` (`cf build` -> `worker/.cloudflare/output`), and `bun run deploy:check` (`cf deploy --prebuilt --dry-run`) inside `worker/`.
- Start Worker (`:8787`) before `bun run dev` (`:7028`); `bun run migrate` hits **prod** (use `bun run migrate:local`).
- `bun run test:e2e:api` (`L3`) & `bun run test:e2e:browser` (`L4`) share `:8787` and isolate state under `worker/.cloudflare/e2e-<id>/`; never run with dev Worker or another E2E.

## Invariants

- **Auth & MCP**: Google OAuth + admin allowlist; isolate `full`/`author` scopes (author posts stay `private` until published).
- **Data**: `src/data/core/` owns SQL/cache/timestamps; entities are pure CRUD (camelCase -> snake_case at edges); hooks log only (D6).
- **MCP**: Keep `afterGet`, best-effort `afterCreate`/`afterUpdate`, `mapCreateInput`/`mapUpdateInput`; reuse `createMockDb()`.
- **Media & search**: Keep original filenames for display/search (UUIDs in R2); preserve FTS syntax & validate pagination.
- **UI & tests**: MVVM (thin routes, DOM-free ViewModels). Restore fake timers (`isolate: false`). No HSTS on localhost.
- **Migrations**: Connection-scoped PRAGMAs need `-- @batch`; apply schema first; never revive retired remote test D1.
- **CD & origin**: `pipeline.yml` owns jp4 CD; Worker separate. Single write origin (`lizheng.blog`); keep `DEPLOY_ORIGIN_MARKER=jp2`.
- **Liveness**: For `/api/live` and monitoring setup, use `system1-live` (`D` class Docker web + `B2` D1 Worker, 2,000 ms deadline, fail-closed `down` 503).
- **Rollback & TLS**: Keep Railway stopped (approval to delete); `tls_client_auth=on` & Caddy `SIGUSR1` in jp2 doc.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml), `scripts/quality/slots.ts`).

- `L2`: `N/A` (`worker/test` mocks D1 in `L1`; `L3` hits real D1). `L1`: Bun 1.5 `bun test --coverage` + `base-ci` `lcov_gate.ts` aggregate >=90/90 (lines/functions) on `src/` & `worker/src/`; no `BRF/BRH` branch records in Bun LCOV.
- `bun lint` lacks Biome's `css/*` (e.g. `noDuplicateProperties`), `html/*`, and `performance/noDelete` rules; `security/noSecrets` is covered by G1 `gitleaks`.
- Root keeps `typescript` solely because Next.js 16.5+ `next build` requires it; S1 runs `bun check --no-script` on both root and `worker/`.
- `P1`: Docker API E2E; zero-dep `.githooks/` (`core.hooksPath=.githooks`) enforces `pre-commit` + `pre-push`.

## Resources & Isolation

| Lane  | Endpoint               | Boundary                                                        |
| ----- | ---------------------- | --------------------------------------------------------------- |
| Dev   | `:7028`, `:8787`       | Local D1; uploads hit real R2                                   |
| L3/L4 | `:17028`/`:27028`      | Per-run `worker/.cloudflare/e2e-<id>/`, `_test_marker`, `:8787` |
| Prod  | `https://lizheng.blog` | Read-only unless authorized; no `-test`                         |

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
