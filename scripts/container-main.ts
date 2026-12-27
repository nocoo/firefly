import fs from "node:fs";
import fsPromises from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type sharp from "sharp";
import pkg from "../package.json" with { type: "json" };

export type SharpFn = typeof sharp;

export const BUNFS_CACHE_PREFIX = "/$bunfs/root/.next/cache";

const SINGLE_PATH_METHODS = [
  "access",
  "existsSync",
  "lstat",
  "lstatSync",
  "mkdir",
  "mkdirSync",
  "open",
  "readdir",
  "readdirSync",
  "readFile",
  "readFileSync",
  "rm",
  "rmSync",
  "stat",
  "statSync",
  "statfs",
  "statfsSync",
  "unlink",
  "unlinkSync",
  "writeFile",
  "writeFileSync",
] as const;

const DUAL_PATH_METHODS = [
  "copyFile",
  "copyFileSync",
  "link",
  "linkSync",
  "rename",
  "renameSync",
] as const;

export function remapBunfsCachePath(
  value: unknown,
  diskCacheDir: string,
  prefix = BUNFS_CACHE_PREFIX,
): unknown {
  if (typeof value === "string") {
    if (value === prefix) return diskCacheDir;
    if (value.startsWith(`${prefix}/`)) {
      return `${diskCacheDir}${value.slice(prefix.length)}`;
    }
    return value;
  }
  if (value instanceof URL && value.protocol === "file:") {
    const filePath = fileURLToPath(value);
    const mapped = remapBunfsCachePath(filePath, diskCacheDir, prefix);
    return typeof mapped === "string" && mapped !== filePath ? pathToFileURL(mapped) : value;
  }
  return value;
}

// Next.js standalone runs with dir="/$bunfs/root" under Bun AOT so require() resolves
// compiled route chunks, while image/data caches try to write under "$dir/.next/cache"
// which is read-only inside /$bunfs. Redirect only that cache subtree to writable disk.
export function redirectBunfsCache(
  diskCacheDir: string,
  targets: readonly Record<string, unknown>[] = [
    fs as unknown as Record<string, unknown>,
    fs.promises as unknown as Record<string, unknown>,
    ...(fsPromises === fs.promises ? [] : [fsPromises as unknown as Record<string, unknown>]),
  ],
  prefix = BUNFS_CACHE_PREFIX,
): void {
  const seen = new Set<Record<string, unknown>>();
  for (const obj of targets) {
    if (seen.has(obj)) continue;
    seen.add(obj);
    for (const name of SINGLE_PATH_METHODS) {
      const orig = obj[name];
      if (typeof orig !== "function") continue;
      obj[name] = function (this: unknown, pathArg: unknown, ...rest: unknown[]) {
        return (orig as (...args: unknown[]) => unknown).call(
          this,
          remapBunfsCachePath(pathArg, diskCacheDir, prefix),
          ...rest,
        );
      };
    }
    for (const name of DUAL_PATH_METHODS) {
      const orig = obj[name];
      if (typeof orig !== "function") continue;
      obj[name] = function (this: unknown, srcArg: unknown, destArg: unknown, ...rest: unknown[]) {
        return (orig as (...args: unknown[]) => unknown).call(
          this,
          remapBunfsCachePath(srcArg, diskCacheDir, prefix),
          remapBunfsCachePath(destArg, diskCacheDir, prefix),
          ...rest,
        );
      };
    }
  }
}

// Sharp's CJS (Next.js image-optimizer) and ESM (route handlers) entries each run
// `cache(true)` on first load; configure both upfront so neither re-enables the 50MB
// libvips operation cache or spawns extra glibc arena threads.
export async function configureSharp(
  loadCjsSharp: () => SharpFn,
  loadEsmSharp: () => Promise<SharpFn>,
): Promise<SharpFn> {
  const cjsSharp = loadCjsSharp();
  const esmSharp = await loadEsmSharp();
  for (const instance of [cjsSharp, esmSharp]) {
    instance.cache(false);
    instance.concurrency(1);
  }
  return cjsSharp;
}

export interface ContainerCliDeps {
  version: string;
  port: string;
  isBunfs: boolean;
  diskCacheDir: string;
  fetchImpl: typeof fetch;
  loadCjsSharp: () => SharpFn;
  loadEsmSharp: () => Promise<SharpFn>;
  redirectCache: (diskCacheDir: string) => void;
  startServer: () => Promise<unknown>;
  writeStdout: (line: string) => void;
  writeStderr: (line: string) => void;
}

export async function runContainerCli(
  argv: readonly string[],
  deps: ContainerCliDeps,
): Promise<number | null> {
  const [flag, ...extra] = argv;
  if (extra.length > 0) {
    deps.writeStderr(`Unexpected arguments: ${argv.join(" ")}`);
    return 2;
  }

  if (flag === "--version") {
    deps.writeStdout(deps.version);
    return 0;
  }

  if (flag === "--healthcheck") {
    try {
      const res = await deps.fetchImpl(`http://127.0.0.1:${deps.port}/api/live`, {
        signal: AbortSignal.timeout(5000),
      });
      return res.ok ? 0 : 1;
    } catch {
      return 1;
    }
  }

  if (flag === "--check-sharp") {
    try {
      const sharpFn = await configureSharp(deps.loadCjsSharp, deps.loadEsmSharp);
      const buf = await sharpFn({
        create: { width: 1, height: 1, channels: 4, background: "#fff" },
      })
        .png()
        .toBuffer();
      if (buf.length === 0) {
        deps.writeStderr("Sharp produced an empty PNG buffer");
        return 1;
      }
      deps.writeStdout("Sharp ready");
      return 0;
    } catch (error) {
      deps.writeStderr(error instanceof Error ? error.message : String(error));
      return 1;
    }
  }

  if (flag !== undefined) {
    deps.writeStderr(`Unknown argument: ${flag}`);
    return 2;
  }

  await configureSharp(deps.loadCjsSharp, deps.loadEsmSharp);
  if (deps.isBunfs) {
    deps.redirectCache(deps.diskCacheDir);
  }
  await deps.startServer();
  return null;
}

if (import.meta.main) {
  const req = createRequire(import.meta.url);
  const exitCode = await runContainerCli(process.argv.slice(2), {
    version: pkg.version,
    port: process.env.PORT || "7028",
    isBunfs: import.meta.url.startsWith("file:///$bunfs/"),
    diskCacheDir: process.env.NEXT_CACHE_DIR || join(process.cwd(), ".next", "cache"),
    fetchImpl: fetch,
    loadCjsSharp: () => req("sharp") as SharpFn,
    loadEsmSharp: async () => (await import("sharp")).default,
    redirectCache: (dir) => redirectBunfsCache(dir),
    startServer: () => import("../server.js"),
    writeStdout: (line) => console.log(line),
    writeStderr: (line) => console.error(line),
  });
  if (exitCode !== null) {
    process.exit(exitCode);
  }
}
