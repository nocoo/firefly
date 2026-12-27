import { readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";

const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const dockerfile = source("Dockerfile");
const dockerignore = source(".dockerignore");
const config = source("next.config.ts");
const compose = source("deploy/compose.yaml");
const ogRoute = source("src/app/api/og/route.tsx");

const requestTimeEntries = [
  ["src/app/layout.tsx", 2],
  ["src/app/(blog)/layout.tsx", 1],
  ["src/app/(blog)/page.tsx", 2],
  ["src/app/(blog)/archive/page.tsx", 2],
  ["src/app/not-found.tsx", 1],
  ["src/app/(blog)/not-found.tsx", 1],
  ["src/app/sitemap.xml/route.ts", 1],
] as const;

describe("production container", () => {
  it("pins Node 26 Debian builder, frozen Bun 1.5, and distroless cc runner", () => {
    expect(dockerfile).toMatch(/FROM node:26\.\d+\.\d+-bookworm-slim@sha256:[a-f0-9]{64} AS base/);
    expect(dockerfile).toMatch(/FROM oven\/bun:1\.5\.0@sha256:[a-f0-9]{64} AS bun/);
    expect(dockerfile).toMatch(
      /FROM gcr\.io\/distroless\/cc-debian12:nonroot@sha256:[a-f0-9]{64} AS runner/,
    );
    expect(dockerfile).toContain("FROM base AS dependencies");
    expect(dockerfile).toContain("FROM base AS builder");
    expect(dockerfile).toContain("COPY package.json bun.lock ./");
    expect(dockerfile).toContain("RUN bun install --frozen-lockfile");
    expect(dockerfile).not.toMatch(/--(?:production|omit|ignore-scripts)|bun update|npm install/);
  });

  it("uses the native Turbopack build without canary workarounds and disables edge runtime on /api/og", () => {
    const pkg = JSON.parse(source("package.json"));
    expect(pkg.dependencies.next).toBe("16.5.3");
    expect(pkg.scripts.build).toBe("next build");
    expect(dockerfile).toContain("npm run build");
    expect(dockerfile).not.toMatch(
      /bun (?:--bun|run build)|ignoreBuildErrors|canary|NEXT_PRIVATE_/,
    );
    expect(config).toMatch(/output:\s*"standalone"/);
    expect(config).toMatch(/imgOptConcurrency:\s*1/);
    expect(config).toMatch(/imgOptOperationCache:\s*false/);
    expect(ogRoute).not.toMatch(/runtime\s*=\s*["']edge["']/);
  });

  it("builds without baked runtime URLs, secrets, or test switches", () => {
    expect([...dockerfile.matchAll(/^ARG (\w+)/gm)].map((match) => match[1])).toEqual([]);
    expect(dockerfile).not.toMatch(/AUTH_URL|R2_PUBLIC_URL/);
    expect(dockerfile).not.toMatch(
      /SECRET|PASSWORD|TOKEN|WORKER_URL|AUTH_GOOGLE|AUTH_ALLOWED|E2E_|VITEST|CI=true/,
    );
    expect(dockerfile).not.toMatch(/--mount=type=secret|COPY .*\.env|ARG \w+=/);
  });

  it("compiles a Bun AOT binary with external sharp and packages a non-root distroless runner", () => {
    expect(dockerfile).toContain("bun build --compile --aot --trim");
    expect(dockerfile).toContain("--aot-allow-code-from-disk");
    expect(dockerfile).toContain("--external sharp");
    expect(dockerfile).toContain("--asset .next");
    expect(dockerfile).toContain("--asset public");
    expect(dockerfile).toContain("--asset node_modules/next/dist/compiled/@vercel/og");
    expect(dockerfile).toContain("MALLOC_ARENA_MAX=2");
    expect(dockerfile).toContain("PORT=7028");
    expect(dockerfile).toContain("HOSTNAME=0.0.0.0");
    expect(dockerfile).toContain("COPY --from=builder /out/firefly ./firefly");
    expect(dockerfile).toContain("COPY --from=builder /out/node_modules ./node_modules");
    expect(dockerfile).toContain(
      "COPY --from=builder --chown=65532:65532 /out/.next/cache ./.next/cache",
    );
    expect(dockerfile).toContain("USER 65532:65532");
    expect(dockerfile).toContain('RUN ["/app/firefly", "--check-sharp"]');
    expect(dockerfile).toContain('ENTRYPOINT ["/app/firefly"]');
    expect(compose).toContain("- /app/firefly");
    expect(compose).toContain("- --healthcheck");
    expect(compose).not.toContain("- node");
  });

  it("allowlists build source without local environments, dependencies or deployment state", () => {
    const rules = dockerignore.trim().split("\n");
    expect(rules[0]).toBe("**");
    expect(rules.filter((rule) => rule.startsWith("!"))).toEqual([
      "!package.json",
      "!bun.lock",
      "!patches/",
      "!patches/**",
      "!next.config.ts",
      "!tsconfig.json",
      "!postcss.config.mjs",
      "!src/",
      "!src/**",
      "!public/",
      "!public/**",
      "!scripts/",
      "!scripts/container-main.ts",
      "!scripts/standalone-server.d.ts",
      "!scripts/wechat-draft.ts",
      "!scripts/wechat-draft.test.ts",
    ]);
    expect(rules).toEqual(
      expect.arrayContaining([
        "**/.env*",
        "**/.dev.vars*",
        "**/*.pem",
        "**/*.key",
        "**/node_modules",
        "**/.cloudflare",
      ]),
    );
  });
});

describe("database-independent prerendering", () => {
  it.each(requestTimeEntries)("defers %s database access until a request", (file, count) => {
    const entry = source(file);
    expect(entry).toMatch(/import \{ connection \} from "next\/server"/);
    expect(entry.match(/await connection\(\);\s+const db = getDb\(\);/g)).toHaveLength(count);
    expect(entry.match(/getDb\(\)/g)).toHaveLength(count);
    expect(entry).not.toMatch(
      /force-dynamic|force-no-store|unstable_noStore|E2E_|WORKER_SECRET|\btry\s*\{/,
    );
  });

  it("retains the explicit public cache, without route-wide cache overrides", () => {
    const entries = requestTimeEntries.map(([file]) => source(file)).join("\n");
    expect(entries + config).not.toMatch(
      /fetchCache\s*[:=]|revalidate\s*[:=]\s*0|cacheMaxMemorySize|cacheHandler/,
    );
    const cache = source("src/data/core/public-cache.ts");
    expect(cache).toMatch(/unstable_cache\(\s*async \(\) =>/);
    expect(cache).toContain("revalidate: REVALIDATE_SECONDS");
    expect(cache).toContain("revalidateTag(TAG, { expire: 0 })");
    expect(source("src/app/sitemap.xml/route.ts")).toContain("PUBLIC_CONTENT_CACHE_CONTROL");
  });

  it("leaves other database-backed GET exports request-time by native Next defaults", () => {
    for (const file of [
      "src/app/feed.xml/route.ts",
      "src/app/llms.txt/route.ts",
      "src/app/sitemap.xsl/route.ts",
    ]) {
      const entry = source(file);
      expect(entry).not.toMatch(/export const (?:dynamic|revalidate)|generateStaticParams/);
    }
  });
});
