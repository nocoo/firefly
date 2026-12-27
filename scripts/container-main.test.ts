import { describe, expect, it, vi } from "bun:test";
import { pathToFileURL } from "node:url";
import {
  BUNFS_CACHE_PREFIX,
  type ContainerCliDeps,
  type SharpFn,
  configureSharp,
  redirectBunfsCache,
  remapBunfsCachePath,
  runContainerCli,
} from "./container-main";

function createMockSharp(pngBytes = Buffer.from([1, 2, 3])) {
  const cache = vi.fn();
  const concurrency = vi.fn();
  const toBuffer = vi.fn(async () => pngBytes);
  const png = vi.fn(() => ({ toBuffer }));
  const fn = Object.assign(
    vi.fn(() => ({ png })),
    { cache, concurrency },
  ) as unknown as SharpFn & {
    cache: ReturnType<typeof vi.fn>;
    concurrency: ReturnType<typeof vi.fn>;
  };
  return { fn, cache, concurrency, png, toBuffer };
}

function createDeps(overrides: Partial<ContainerCliDeps> = {}) {
  const cjs = createMockSharp();
  const esm = createMockSharp();
  const stdout: string[] = [];
  const stderr: string[] = [];
  const redirectCache = vi.fn();
  const startServer = vi.fn(async () => undefined);
  const fetchImpl = vi.fn(
    async () => new Response("ok", { status: 200 }),
  ) as unknown as typeof fetch;

  const deps: ContainerCliDeps = {
    version: "2.20.2",
    port: "7028",
    isBunfs: true,
    diskCacheDir: "/app/.next/cache",
    fetchImpl,
    loadCjsSharp: vi.fn(() => cjs.fn),
    loadEsmSharp: vi.fn(async () => esm.fn),
    redirectCache,
    startServer,
    writeStdout: (line) => stdout.push(line),
    writeStderr: (line) => stderr.push(line),
    ...overrides,
  };

  return { deps, cjs, esm, stdout, stderr, redirectCache, startServer, fetchImpl };
}

describe("remapBunfsCachePath", () => {
  it("remaps exact and nested /$bunfs cache paths to disk", () => {
    expect(remapBunfsCachePath(BUNFS_CACHE_PREFIX, "/app/.next/cache")).toBe("/app/.next/cache");
    expect(remapBunfsCachePath(`${BUNFS_CACHE_PREFIX}/images/a.webp`, "/app/.next/cache")).toBe(
      "/app/.next/cache/images/a.webp",
    );
  });

  it("preserves unrelated strings, sibling prefixes, and non-cache URLs", () => {
    expect(remapBunfsCachePath("/$bunfs/root/.next/cache-other/x", "/app/.next/cache")).toBe(
      "/$bunfs/root/.next/cache-other/x",
    );
    expect(remapBunfsCachePath("/app/public/logo.png", "/app/.next/cache")).toBe(
      "/app/public/logo.png",
    );
    const httpUrl = new URL("https://lizheng.blog/logo.png");
    expect(remapBunfsCachePath(httpUrl, "/app/.next/cache")).toBe(httpUrl);
    expect(remapBunfsCachePath(42, "/app/.next/cache")).toBe(42);
  });

  it("remaps file:// URLs pointing inside /$bunfs cache", () => {
    const fileUrl = pathToFileURL(`${BUNFS_CACHE_PREFIX}/fetch-cache/entry`);
    const remapped = remapBunfsCachePath(fileUrl, "/app/.next/cache") as URL;
    expect(remapped).toBeInstanceOf(URL);
    expect(remapped.href).toBe(pathToFileURL("/app/.next/cache/fetch-cache/entry").href);
  });
});

describe("redirectBunfsCache", () => {
  it("wraps single-path and dual-path methods without double-wrapping duplicate targets", () => {
    const seen: unknown[][] = [];
    const target: Record<string, unknown> = {
      mkdir: (...args: unknown[]) => seen.push(["mkdir", ...args]),
      link: (...args: unknown[]) => seen.push(["link", ...args]),
      other: 123,
    };

    redirectBunfsCache("/app/.next/cache", [target, target]);
    (target.mkdir as (p: string, opts: object) => void)(`${BUNFS_CACHE_PREFIX}/images`, {
      recursive: true,
    });
    (target.link as (a: string, b: string) => void)(
      `${BUNFS_CACHE_PREFIX}/fetch-cache/tmp`,
      `${BUNFS_CACHE_PREFIX}/fetch-cache/key`,
    );

    expect(seen).toEqual([
      ["mkdir", "/app/.next/cache/images", { recursive: true }],
      ["link", "/app/.next/cache/fetch-cache/tmp", "/app/.next/cache/fetch-cache/key"],
    ]);
  });
});

describe("configureSharp", () => {
  it("disables cache and pins concurrency=1 on both CJS and ESM sharp instances", async () => {
    const cjs = createMockSharp();
    const esm = createMockSharp();
    const returned = await configureSharp(
      () => cjs.fn,
      async () => esm.fn,
    );
    expect(returned).toBe(cjs.fn);
    expect(cjs.cache).toHaveBeenCalledWith(false);
    expect(cjs.concurrency).toHaveBeenCalledWith(1);
    expect(esm.cache).toHaveBeenCalledWith(false);
    expect(esm.concurrency).toHaveBeenCalledWith(1);
  });
});

describe("runContainerCli", () => {
  it("prints version without loading sharp or starting server", async () => {
    const { deps, stdout, startServer } = createDeps();
    const code = await runContainerCli(["--version"], deps);
    expect(code).toBe(0);
    expect(stdout).toEqual(["2.20.2"]);
    expect(deps.loadCjsSharp).not.toHaveBeenCalled();
    expect(startServer).not.toHaveBeenCalled();
  });

  it("checks local /api/live for --healthcheck without loading sharp", async () => {
    const okCase = createDeps({ port: "17028" });
    expect(await runContainerCli(["--healthcheck"], okCase.deps)).toBe(0);
    expect(okCase.fetchImpl).toHaveBeenCalledWith(
      "http://127.0.0.1:17028/api/live",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(okCase.deps.loadCjsSharp).not.toHaveBeenCalled();

    const failStatus = createDeps({
      fetchImpl: vi.fn(async () => new Response("err", { status: 503 })) as unknown as typeof fetch,
    });
    expect(await runContainerCli(["--healthcheck"], failStatus.deps)).toBe(1);

    const failNetwork = createDeps({
      fetchImpl: vi.fn(async () => {
        throw new Error("ECONNREFUSED");
      }) as unknown as typeof fetch,
    });
    expect(await runContainerCli(["--healthcheck"], failNetwork.deps)).toBe(1);
  });

  it("verifies sharp encoding on --check-sharp and fails closed on empty/error", async () => {
    const okCase = createDeps();
    expect(await runContainerCli(["--check-sharp"], okCase.deps)).toBe(0);
    expect(okCase.stdout).toEqual(["Sharp ready"]);
    expect(okCase.cjs.cache).toHaveBeenCalledWith(false);
    expect(okCase.cjs.concurrency).toHaveBeenCalledWith(1);
    expect(okCase.startServer).not.toHaveBeenCalled();

    const emptySharp = createMockSharp(Buffer.alloc(0));
    const emptyCase = createDeps({ loadCjsSharp: () => emptySharp.fn });
    expect(await runContainerCli(["--check-sharp"], emptyCase.deps)).toBe(1);
    expect(emptyCase.stderr[0]).toContain("empty PNG");

    const errCase = createDeps({
      loadCjsSharp: () => {
        throw new Error("dlopen failed");
      },
    });
    expect(await runContainerCli(["--check-sharp"], errCase.deps)).toBe(1);
    expect(errCase.stderr[0]).toContain("dlopen failed");
  });

  it("rejects unknown or extra CLI arguments with exit code 2", async () => {
    const unknown = createDeps();
    expect(await runContainerCli(["--unknown"], unknown.deps)).toBe(2);
    expect(unknown.stderr[0]).toContain("Unknown argument");

    const extra = createDeps();
    expect(await runContainerCli(["--version", "extra"], extra.deps)).toBe(2);
    expect(extra.stderr[0]).toContain("Unexpected arguments");
  });

  it("configures sharp, redirects bunfs cache when embedded, and starts server", async () => {
    const bunfsCase = createDeps({ isBunfs: true, diskCacheDir: "/app/.next/cache" });
    expect(await runContainerCli([], bunfsCase.deps)).toBeNull();
    expect(bunfsCase.cjs.cache).toHaveBeenCalledWith(false);
    expect(bunfsCase.esm.concurrency).toHaveBeenCalledWith(1);
    expect(bunfsCase.redirectCache).toHaveBeenCalledWith("/app/.next/cache");
    expect(bunfsCase.startServer).toHaveBeenCalledTimes(1);

    const diskCase = createDeps({ isBunfs: false });
    expect(await runContainerCli([], diskCase.deps)).toBeNull();
    expect(diskCase.redirectCache).not.toHaveBeenCalled();
    expect(diskCase.startServer).toHaveBeenCalledTimes(1);
  });
});
