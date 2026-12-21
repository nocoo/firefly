#!/usr/bin/env bun
import { spawn, type Subprocess } from "bun";
import * as fs from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { WorkerHttpAdapter } from "./migrations/db-adapter";

const BUN = process.execPath;
const CF = `${process.cwd()}/worker/node_modules/.bin/cf`;
const [API_PORT, BROWSER_PORT, WORKER_PORT] = [17028, 27028, 8787];
const SYS_ENV = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "USER", "SHELL", "LANG"].map((k) => [k, process.env[k]]),
);

const args = process.argv.slice(2);
const apiOnly = args.includes("--api-only");
const browserOnly = args.includes("--browser-only");
const image = args
  .find((a) => a.startsWith("--container-image="))
  ?.slice("--container-image=".length);
if (
  image !== undefined &&
  (process.platform !== "linux" || !/^[a-zA-Z0-9][a-zA-Z0-9_./:@-]*$/.test(image))
) {
  throw new Error(
    "Container E2E requires Linux host networking and an explicit local image reference",
  );
}

fs.mkdirSync(resolve("worker/.cloudflare"), { recursive: true });
const RUN_DIR = fs.mkdtempSync(resolve("worker/.cloudflare/e2e-"));
const RUN_ID = crypto.randomUUID();
const [PERSIST_D1, PERSIST_R2] = [join(RUN_DIR, "d1"), join(RUN_DIR, "r2")];
const LOG_DIR = resolve(".cloudflare/e2e-logs");
const WORKER_LOG = join(LOG_DIR, "worker.log");
const nextLog = (port: number) => join(LOG_DIR, `next-${port}.log`);

const procs: Subprocess[] = [];
const containers: string[] = [];
const prematureExits: string[] = [];
let shuttingDown = false;
let didBuild = false;

function dumpLogs(): void {
  const logs = [
    WORKER_LOG,
    ...(!browserOnly ? [nextLog(API_PORT)] : []),
    ...(!apiOnly ? [nextLog(BROWSER_PORT)] : []),
  ];
  for (const p of logs) {
    if (!fs.existsSync(p)) continue;
    const tail = fs.readFileSync(p, "utf-8").split("\n").slice(-80).join("\n") || "(empty)";
    console.error(`\n──── ${p} (last 80 lines) ────\n${tail}\n${"─".repeat(60)}`);
  }
}

function cleanup(): void {
  shuttingDown = true;
  for (const name of containers.splice(0)) {
    Bun.spawnSync(["docker", "rm", "--force", name], { stdout: "ignore", stderr: "ignore" });
  }
  for (const p of procs) {
    try {
      p.kill();
    } catch {
      // already exited
    }
  }
}

function fail(msg: string): never {
  console.error(`❌ ${msg}`);
  dumpLogs();
  cleanup();
  process.exit(1);
}

function spawnSidecar(
  name: string,
  cmd: string[],
  logPath: string,
  env: Record<string, string | undefined>,
  cwd = process.cwd(),
): void {
  const fd = fs.openSync(logPath, "a");
  const proc = spawn(cmd, { cwd, env, stdout: fd, stderr: fd });
  fs.closeSync(fd);
  procs.push(proc);
  void proc.exited.then((code) => {
    if (shuttingDown) return;
    prematureExits.push(`${name} (code ${code})`);
    console.error(`❌ Sidecar '${name} (code ${code})' exited unexpectedly mid-run`);
  });
}

async function waitForUrl(url: string, label: string, timeoutMs: number, strictOk = false) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(2000),
        headers: { "x-forwarded-proto": "https" },
      });
      if (strictOk ? res.ok : res.ok || res.status < 500) {
        console.log(`▸ ${label} ready`);
        return;
      }
    } catch {
      // not ready yet
    }
    await Bun.sleep(500);
  }
  fail(`${label} failed to start (${url}) within ${timeoutMs}ms`);
}

function newestMtime(paths: string[]): number {
  let newest = 0;
  const walk = (target: string) => {
    if (!fs.existsSync(target)) return;
    const st = fs.statSync(target);
    if (st.isFile()) {
      if (st.mtimeMs > newest) newest = st.mtimeMs;
      return;
    }
    for (const e of fs.readdirSync(target, { withFileTypes: true })) {
      if (!e.isDirectory() || (e.name !== "node_modules" && !e.name.startsWith("."))) {
        walk(join(target, e.name));
      }
    }
  };
  for (const p of paths) walk(p);
  return newest;
}

function buildNextOnce(env: Record<string, string | undefined>): void {
  if (didBuild) return;
  const inputs =
    "src public next.config.ts package.json bun.lock tsconfig.json postcss.config.mjs".split(" ");
  if (
    fs.existsSync(".next/BUILD_ID") &&
    fs.statSync(".next/BUILD_ID").mtimeMs >= newestMtime(inputs)
  ) {
    console.log("▸ Reusing existing .next build (sources unchanged)");
    didBuild = true;
    return;
  }
  console.log("▸ Building Next.js for E2E (production build)...");
  const res = Bun.spawnSync([BUN, "run", "build"], { env, stdout: "ignore", stderr: "pipe" });
  if (res.exitCode !== 0) fail(`Next.js build failed:\n${res.stderr.toString().slice(-500)}`);
  didBuild = true;
}

function startNext(env: Record<string, string | undefined>, port: number): void {
  if (!image) buildNextOnce(env);
  console.log(`▸ Starting Next.js (production) on port ${port}...`);
  const portEnv = { ...env, PORT: `${port}`, R2_PUBLIC_URL: `http://localhost:${port}/__e2e-r2` };
  let cmd = [BUN, "run", "next", "start", "-p", `${port}`];
  if (image) {
    const name = `firefly-e2e-${RUN_ID}-${port}`;
    const cEnv = {
      ...Object.fromEntries(Object.entries(portEnv).filter(([k]) => !(k in SYS_ENV))),
      NODE_ENV: "production",
      HOSTNAME: "0.0.0.0",
    };
    fs.mkdirSync(PERSIST_R2, { recursive: true });
    fs.chmodSync(PERSIST_R2, 0o777);
    containers.push(name);
    const flags = Object.entries(cEnv).flatMap(([k, v]) =>
      v === undefined ? [] : ["--env", `${k}=${v}`],
    );
    const base = ["docker", "run", "--rm", "--pull=never", "--name", name, "--network", "host"];
    cmd = [...base, "--volume", `${PERSIST_R2}:${PERSIST_R2}`, ...flags, image];
  }
  spawnSidecar(`next-${port}`, cmd, nextLog(port), portEnv);
}

const runSuite = (cmd: string[], env: Record<string, string | undefined>, port: number) =>
  spawn(cmd, {
    env: { ...env, E2E_BASE_URL: `http://localhost:${port}` },
    stdout: "inherit",
    stderr: "inherit",
  }).exited;

for (const [sig, code] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const) {
  process.on(sig, () => {
    cleanup();
    process.exit(code);
  });
}

async function main(): Promise<void> {
  const nextPorts = [...(!browserOnly ? [API_PORT] : []), ...(!apiOnly ? [BROWSER_PORT] : [])];
  for (const port of [WORKER_PORT, ...nextPorts]) {
    await new Promise<void>((ok, err) => {
      const srv = createServer();
      srv.once("error", err);
      srv.listen(port, () => srv.close(() => ok()));
    });
  }

  console.log(`▸ Isolated D1 + R2: ${RUN_DIR}`);
  const r2Dest = join(PERSIST_R2, "wp-content/uploads/test-e2e.jpg");
  fs.mkdirSync(dirname(r2Dest), { recursive: true });
  fs.writeFileSync(r2Dest, fs.readFileSync(resolve("public/social/journal-zh.57dfb0b67f98.jpg")));
  fs.rmSync(LOG_DIR, { recursive: true, force: true });
  fs.mkdirSync(LOG_DIR, { recursive: true });
  console.log(`▸ Capturing worker/next output under ${LOG_DIR}`);

  const r2Port = browserOnly ? BROWSER_PORT : API_PORT;
  const local = "local-e2e";
  const env: Record<string, string | undefined> = {
    ...SYS_ENV,
    CF_ACCOUNT_ID: local,
    CF_API_TOKEN: "",
    CF_D1_DATABASE_ID: "00000000-0000-0000-0000-000000000000",
    AUTH_SECRET: "firefly-local-e2e-secret-not-production",
    AUTH_URL: `http://localhost:${r2Port}`,
    AUTH_ALLOWED_EMAILS: "e2e@test.local",
    AUTH_GOOGLE_ID: local,
    AUTH_GOOGLE_SECRET: local,
    R2_ACCESS_KEY_ID: local,
    R2_SECRET_ACCESS_KEY: local,
    WORKER_URL: `http://localhost:${WORKER_PORT}`,
    WORKER_SECRET: "test-secret",
    E2E_SKIP_AUTH: "true",
    CI: "true",
    E2E_TEST_RUNNER: "true",
    E2E_RUN_ID: RUN_ID,
    R2_BUCKET_NAME: local,
    R2_PUBLIC_URL: `http://localhost:${r2Port}/__e2e-r2`,
    R2_KEY_PREFIX: "e2e/",
    E2E_R2_LOCAL_DIR: PERSIST_R2,
  };

  console.log(`▸ Starting local worker on port ${WORKER_PORT}...`);
  const wArgs = `dev --mode test -- --host 127.0.0.1 --port ${WORKER_PORT} --strictPort`.split(" ");
  spawnSidecar(
    "cf-worker",
    [CF, ...wArgs],
    WORKER_LOG,
    { ...SYS_ENV, CF_PERSIST_DIR: PERSIST_D1 },
    `${process.cwd()}/worker`,
  );
  await waitForUrl(
    `http://localhost:${WORKER_PORT}/api/v1/health`,
    `Test worker (:${WORKER_PORT})`,
    30_000,
    true,
  );

  const testDb = new WorkerHttpAdapter(`http://localhost:${WORKER_PORT}`, "test-secret");
  const tables = await testDb.query(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%'",
  );
  if (tables.length !== 0) throw new Error("Refusing to seed a non-empty test database");
  await testDb.execute("CREATE TABLE _test_marker (run_id TEXT NOT NULL)");
  await testDb.execute(`INSERT INTO _test_marker (run_id) VALUES ('${RUN_ID}')`);
  const marker = await testDb.query<{ run_id: string }>("SELECT run_id FROM _test_marker");
  if (marker.length !== 1 || marker[0].run_id !== RUN_ID)
    throw new Error("Test database marker mismatch");

  console.log("▸ Applying DB migrations to local D1...");
  try {
    const { applyAll } = await import("./migrations/runner.ts");
    const r = await applyAll("local");
    console.log(
      `▸ Migrations: ${r.applied.length} applied, ${r.skipped.length} already up-to-date`,
    );
  } catch (err) {
    fail(`Migration failed: ${String(err)}`);
  }

  for (const port of nextPorts) startNext(env, port);
  await Promise.all(
    nextPorts.map((p) => waitForUrl(`http://localhost:${p}/api/posts`, `Next.js (:${p})`, 60_000)),
  );

  let exitCode = 0;
  if (!browserOnly) {
    console.log("\n▸ Running API E2E tests (L3)...\n");
    const serialFiles = [
      "e2e/api/backup.test.ts",
      "e2e/api/backup-pull.test.ts",
      "e2e/api/settings.test.ts",
      "e2e/api/settings-ai.test.ts",
      "e2e/api/auth.test.ts",
      "e2e/api/unfurl-enhance.test.ts",
      "e2e/api/admin-comments.test.ts",
    ];
    const serialSet = new Set(serialFiles);
    const parallelFiles = [...new Bun.Glob("e2e/api/**/*.test.ts").scanSync(".")]
      .sort()
      .filter((f) => !serialSet.has(f));
    for (const cmd of [
      [BUN, "test", "--timeout", "30000", "--parallel", "8", ...parallelFiles],
      [BUN, "test", "--timeout", "30000", ...serialFiles],
      [BUN, "test", "--timeout", "30000", "e2e/cache"],
    ]) {
      if ((await runSuite(cmd, env, API_PORT)) !== 0) exitCode = 1;
    }
  }
  if (!apiOnly) {
    console.log("\n▸ Running browser E2E tests (L4)...\n");
    const pw = [BUN, "x", "playwright", "test", "--config", "e2e/playwright.config.ts"];
    if ((await runSuite(pw, env, BROWSER_PORT)) !== 0) exitCode = 1;
  }

  if (prematureExits.length > 0 && exitCode === 0) {
    console.error(
      `❌ Sidecars exited during the run: ${prematureExits.join(", ")} — treating as failure`,
    );
    exitCode = 1;
  }
  if (exitCode !== 0) dumpLogs();
  cleanup();
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  cleanup();
  process.exit(1);
});
