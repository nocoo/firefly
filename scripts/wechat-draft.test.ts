import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "cheerio";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "bun:test";
import { type ExportablePost, renderPostExport } from "../src/lib/post-export";
import { runWeChatDraft } from "./wechat-draft";

const ID = "427cb58b-4590-4f6a-8997-e718f432e04c";
const DRY = [ID, "--dry-run"];
const TOKEN = "fixture-access-token";
const BLOG = "https://lizheng.blog";
const CDN = "https://assets.example.com";
const MCP = "/api/mcp";
const TOK = "/cgi-bin/stable_token";
const UP = "/cgi-bin/media/uploadimg";
const MAT = "/cgi-bin/material/add_material";
const ADD = "/cgi-bin/draft/add";
const [KEY, APP, SEC] = ["fixture-mcp-key", "fixture-app-id", "fixture-app-secret"];
const env = { MCP_FIREFLY_API_KEY: KEY, WECHAT_APPID: APP, WECHAT_APPSECRET: SEC };
const RPC_HDR = ["POST", `Bearer ${KEY}`, "application/json, text/event-stream", BLOG, "error"];
const TOK_REQ = { grant_type: "client_credential", appid: APP, secret: SEC, force_refresh: false };
const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } })
  .png()
  .toBuffer();
const jpeg = await sharp(png).jpeg().toBuffer();
const webp = await sharp(png).webp().toBuffer();

type Status = "draft" | "published" | "private" | "archived";
const post = {
  id: ID,
  slug: "example-post",
  title: "Example post",
  content: `## Heading\n\n[Link](https://example.com)\n\n![One](${CDN}/body.png?a=1&b=2)\n\n![Two](${CDN}/body.png?a=1&b=2)`,
  excerpt: "Article excerpt",
  featured_image: `${CDN}/cover.png` as string | null,
  reference_url: "https://example.com/reference",
  reference_title: "Reference",
  reference_description: "Description",
  reference_image: `${CDN}/reference.png`,
  status: "published" as Status,
  published_at: 1773000000 as number | null,
  human_name: "Li Zheng" as string | null,
} satisfies ExportablePost & Record<string, unknown>;
type FixturePost = Omit<typeof post, "published_at"> & {
  published_at?: number | null;
  canonical_url?: string | null;
};
type Opts = {
  exportAvailable?: boolean;
  post?: FixturePost;
  html?: string;
  override?: (u: URL, init?: RequestInit) => Response | undefined;
};
const wp = (o: Partial<FixturePost>): FixturePost => ({ ...post, ...o });
const dirs: string[] = [];
afterEach(() => Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true }))));
const J = Response.json;
const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body));

function mockNet(opts: Opts = {}) {
  const art = opts.post ?? post;
  let n = 0;
  const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const u = new URL(input instanceof Request ? input.url : input);
    const ov = opts.override?.(u, init);
    if (ov) return ov;
    const h = new Headers(init?.headers);
    const p = u.pathname;
    if (u.hostname === "lizheng.blog" && p === MCP) {
      const m = [init?.method, h.get("authorization"), h.get("accept"), h.get("origin")];
      expect([...m, init?.redirect]).toEqual(RPC_HDR);
      const rpc = bodyOf(init);
      const ok = (result: unknown) => J({ jsonrpc: "2.0", id: rpc.id, result });
      if (rpc.method === "tools/list") {
        const names = opts.exportAvailable === false ? ["get_post"] : ["get_post", "export_post"];
        return ok({ tools: names.map((name) => ({ name })) });
      }
      expect(rpc.method).toBe("tools/call");
      let data: unknown = art;
      if (rpc.params.name !== "get_post") {
        const exp = { name: "export_post", arguments: { id: ID, format: "wechat" } };
        expect(rpc.params).toEqual(exp);
        const html = opts.html ?? renderPostExport(art, "wechat").html;
        data = { id: art.id, slug: art.slug, format: "wechat", html };
      }
      return ok({ content: [{ type: "text", text: JSON.stringify(data) }] });
    }
    if (u.hostname === "api.weixin.qq.com") {
      const wxMeta = [init?.method, h.get("authorization"), init?.redirect];
      expect(wxMeta).toEqual(["POST", null, "error"]);
      if (p === TOK) {
        expect(bodyOf(init)).toEqual(TOK_REQ);
        return J({ access_token: TOKEN, expires_in: 7200 });
      }
      expect(u.searchParams.get("access_token")).toBe(TOKEN);
      if (p === UP) return J({ url: `https://mmbiz.qpic.cn/uploaded-${++n}.png` });
      if (p === MAT) expect(u.searchParams.get("type")).toBe("image");
      else expect(p).toBe(ADD);
      return J({ media_id: p === MAT ? "fixture-thumb-id" : "fixture-draft-id" });
    }
    expect(h.get("authorization")).toBeNull();
    return new Response(png, { headers: { "Content-Type": "image/png" } });
  });
  const log = vi.fn<(message: string) => void>();
  return { fetcher, log, options: { env, fetch: fetcher as unknown as typeof fetch, log } };
}

type Net = ReturnType<typeof mockNet>;
const callsTo = (net: Net, p: string) =>
  net.fetcher.mock.calls.filter(([u]) => new URL(String(u)).pathname === p);
const count = (net: Net, p: string) => callsTo(net, p).length;
const urlsOf = (net: Net) => net.fetcher.mock.calls.map(([u]) => String(u));
const draftOf = (net: Net) => bodyOf(callsTo(net, ADD)[0][1]).articles[0];
const assetOpt = (make: () => Response): Opts => ({
  override: (u) => (u.hostname === "assets.example.com" ? make() : undefined),
});
const runDraft = async (opts: Opts, args = [ID]) => {
  const net = mockNet(opts);
  await runWeChatDraft(args, net.options);
  return { net, article: draftOf(net) };
};
const draft = async (o: Opts, args = [ID]) => (await runDraft(o, args)).article;
const runDry = async (args: string[], opts: Parameters<typeof runWeChatDraft>[1]) => {
  const res = await runWeChatDraft(args, opts);
  if (!res.dryRun) throw new Error("Expected dry run");
  dirs.push(join(res.htmlPath, ".."));
  return res;
};
const failNet = async (args: string[], opts: Opts, msg: string | RegExp) => {
  const net = mockNet(opts);
  await expect(runWeChatDraft(args, net.options)).rejects.toThrow(msg);
  return net;
};
const noSecrets = (text: string) => {
  for (const s of [...Object.values(env), TOKEN]) expect(text).not.toContain(s);
};
const [LIMIT, DECODE, READ] = [
  "20 MiB download limit",
  "Image could not be decoded",
  "Could not read image download",
];
const TOO_LONG = "content must be fewer than 20000 characters";

describe("WeChat draft CLI", () => {
  it("rejects invalid CLI args before network access", async () => {
    const u = `${ID} --source-url`;
    const usage = `--dry-run|one two|one --publish|one --dry-run --dry-run|${u}|${u} --dry-run|${u} https://a.test/1 --source-url https://a.test/2`;
    const bad = "/relative|file:///etc/passwd|javascript:alert(1)|https://user:pass@example.com";
    const abs = "absolute HTTP(S) URL";
    for (const args of [[], [""], ...usage.split("|").map((s) => s.split(" "))])
      expect((await failNet(args, {}, "Usage:")).fetcher).not.toHaveBeenCalled();
    for (const x of bad.split("|"))
      expect((await failNet([ID, "--source-url", x], {}, abs)).fetcher).not.toHaveBeenCalled();
  });

  it("requires MCP key and loads credentials file with env precedence", async () => {
    const n0 = mockNet();
    const p0 = runWeChatDraft(DRY, { ...n0.options, env: {} });
    await expect(p0).rejects.toThrow("MCP_FIREFLY_API_KEY is required");
    expect(n0.fetcher).not.toHaveBeenCalled();
    const dir = await mkdtemp(join(tmpdir(), "wechat-creds-"));
    dirs.push(dir);
    const credPath = join(dir, "credentials.env");
    const txt = `export WECHAT_APPID='file-app-id'\nexport WECHAT_APPSECRET="${SEC}"\nexport IGNORED='$(touch nope)'\n`;
    await writeFile(credPath, txt);
    const pEnv = { MCP_FIREFLY_API_KEY: KEY, WECHAT_APPID: APP };
    await runDry(DRY, { ...mockNet().options, credentialsPath: credPath, env: pEnv });
    const n2 = mockNet();
    const cPath = join(dir, "missing.env");
    const miss = { ...n2.options, env: { MCP_FIREFLY_API_KEY: KEY }, credentialsPath: cPath };
    await expect(runWeChatDraft(DRY, miss)).rejects.toThrow("WECHAT_APPID and WECHAT_APPSECRET");
    expect(n2.fetcher).not.toHaveBeenCalled();
  });

  it("dry-run writes 0600 HTML without writes or leaks, and falls back only without export_post", async () => {
    const expectedHtml = renderPostExport(post, "wechat").html;
    const net = mockNet();
    const res = await runDry(DRY, net.options);
    const m1 = (await stat(res.htmlPath)).mode & 0o777;
    const m2 = (await stat(join(res.htmlPath, ".."))).mode & 0o777;
    expect([await readFile(res.htmlPath, "utf8"), m1, m2]).toEqual([expectedHtml, 0o600, 0o700]);
    const getP = bodyOf(callsTo(net, MCP)[1][1]).params;
    expect(getP).toEqual({ name: "get_post", arguments: { id: ID } });
    const urls = urlsOf(net).map((u) => new URL(u));
    const wxPaths = urls.filter((u) => u.hostname === "api.weixin.qq.com").map((u) => u.pathname);
    const assetN = urls.filter((u) => u.hostname === "assets.example.com").length;
    expect([wxPaths, assetN]).toEqual([[TOK], 3]);
    expect(net.log).toHaveBeenCalledWith(`HTML: ${res.htmlPath}`);
    noSecrets(net.log.mock.calls.flat().join("\n"));
    const lNet = mockNet({ exportAvailable: false });
    const lRes = await runDry(["example-post", "--dry-run"], lNet.options);
    const got = [lRes.renderedLocally, await readFile(lRes.htmlPath, "utf8")];
    expect(got).toEqual([true, expectedHtml]);
    const rawCalls = callsTo(lNet, MCP).map(([, i]) => bodyOf(i));
    const toolCalls = rawCalls.filter((c) => c.method === "tools/call");
    const want = { params: { name: "get_post", arguments: { slug: "example-post" } } };
    expect(toolCalls).toEqual([expect.objectContaining(want)]);
  });

  it("uploads distinct body images + cover material, rewrites URLs, and creates a draft", async () => {
    const net = mockNet();
    const res = await runWeChatDraft([ID], net.options);
    expect(res).toEqual({ dryRun: false, mediaId: "fixture-draft-id", renderedLocally: false });
    const isWrite = ([u]: [unknown, ...unknown[]]) =>
      new URL(String(u)).hostname === "api.weixin.qq.com" && !String(u).includes(TOK);
    const writes = net.fetcher.mock.calls.filter(isWrite);
    expect(writes.map(([u]) => new URL(String(u)).pathname)).toEqual([UP, UP, UP, MAT, ADD]);
    for (const [, init] of writes.slice(0, -1)) {
      const file = (init!.body as FormData).get("media") as File;
      expect([file.name, file.type]).toEqual(["image.png", "image/png"]);
      expect(Buffer.from(await file.arrayBuffer())).toEqual(png);
    }
    const art = draftOf(net);
    const wantArt = {
      title: post.title,
      author: "李老板",
      digest: post.excerpt,
      content_source_url: `${BLOG}/2026/03/example-post`,
      thumb_media_id: "fixture-thumb-id",
    };
    expect(art).toMatchObject(wantArt);
    const $ = load(art.content);
    const srcs = [...$("img")].map((i) => $(i).attr("src") ?? "");
    const allWx = srcs.every((s) => s.startsWith("https://mmbiz.qpic.cn/"));
    expect([srcs.length, allWx, srcs[2] === srcs[3]]).toEqual([4, true, true]);
    const has = [art.content.includes("style="), art.content.includes("wechat-footnotes")];
    expect(has).toEqual([true, true]);
    expect(net.log.mock.calls).toEqual([["media_id: fixture-draft-id"]]);
  });

  it("resolves relative URLs, strips alternate attrs, and handles author/source URL rules", async () => {
    const html =
      '<section><img src="/body.png?a=1&amp;b=2" srcset="/alt.png 2x" sizes="100vw" data-original-src="/orig.png"><p>/body.png?a=1&amp;b=2</p></section>';
    const { net, article } = await runDraft({ html });
    expect(urlsOf(net)).toContain(`${BLOG}/body.png?a=1&b=2`);
    expect(article.content).not.toMatch(/srcset|sizes=|data-original-src/);
    expect(article.content).toContain("<p>/body.png?a=1&amp;b=2</p>");
    const dp = wp({ status: "draft", published_at: null });
    const srcArgs = [ID, "--source-url", "https://example.com/future"];
    const { net: n2 } = await runDraft({ post: dp, html: '<img src="/body.png">' }, srcArgs);
    const u2 = urlsOf(n2);
    const hasEx = u2.some((u) => u.startsWith("https://example.com"));
    expect([u2.includes(`${BLOG}/body.png`), hasEx]).toEqual([true, false]);
    for (const human_name of [null, "", "   ", "Other Author", "x".repeat(17)]) {
      const p = wp({ human_name, published_at: null, excerpt: "😀".repeat(120) });
      const a = await draft({ post: p });
      expect([a.author, a.digest]).toEqual(["李老板", "😀".repeat(120)]);
      expect(a).not.toHaveProperty("content_source_url");
    }
    const canon = `${BLOG}/2026/04/server-canonical`;
    expect((await draft({ post: wp({ canonical_url: canon }) })).content_source_url).toBe(canon);
    const ovr = `${BLOG}/2027/01/confirmed-future-url`;
    const ovrArgs = ["--source-url", ovr, ID];
    for (const status of ["draft", "published"] as const) {
      const p = wp({ status, canonical_url: `${BLOG}/old` });
      expect((await draft({ post: p }, ovrArgs)).content_source_url).toBe(ovr);
    }
    const ts = Date.parse("2026-03-31T23:30:00Z") / 1000;
    for (const tz of ["Asia/Shanghai", "America/Los_Angeles"]) {
      vi.stubEnv("TZ", tz);
      try {
        const a = await draft({ post: wp({ published_at: ts }) });
        expect(a.content_source_url).toBe(`${BLOG}/2026/03/example-post`);
      } finally {
        vi.unstubAllEnvs();
      }
    }
    const { published_at: pub, ...undated } = post;
    const rows = `draft:null draft:${pub} private:${pub} archived:${pub} published:null published:0 published:undef`;
    for (const row of rows.split(" ")) {
      const [status, raw] = row.split(":") as [Status, string];
      const extra = raw === "undef" ? {} : { published_at: raw === "null" ? null : Number(raw) };
      const p = { ...undated, status, ...extra, canonical_url: `${BLOG}/not-public` };
      expect(await draft({ post: p })).not.toHaveProperty("content_source_url");
    }
  });

  it("enforces draft size and Unicode limits before/after image upload expansion", async () => {
    const oversized: [Opts, string][] = [
      [{ post: wp({ title: "x".repeat(33) }) }, "title exceeds 32 characters"],
      [{ post: wp({ excerpt: "x".repeat(121) }) }, "digest exceeds 120 characters"],
      [{ html: `<p>${"x".repeat(19_993)}</p>` }, TOO_LONG],
      [{ html: `<p>${"x".repeat(19_994)}</p>` }, TOO_LONG],
    ];
    for (const [opts, msg] of oversized) {
      const net = await failNet([ID], opts, msg);
      expect(urlsOf(net).every((u) => new URL(u).pathname === MCP)).toBe(true);
    }
    const fields = { title: "😀".repeat(32), excerpt: "😀".repeat(120) };
    const html = `<p>${"x".repeat(19_992)}</p>`;
    const a = await draft({ post: wp(fields), html });
    const want = { title: fields.title, author: "李老板", digest: fields.excerpt, content: html };
    expect(a).toMatchObject(want);
    const bigUrl = `https://mmbiz.qpic.cn/${"x".repeat(300)}.png`;
    const bigHtml = `<p>${"x".repeat(19_800)}</p><img src="/body.png">`;
    const ov: Opts["override"] = (u) => (u.pathname === UP ? J({ url: bigUrl }) : undefined);
    const exp = await failNet([ID], { html: bigHtml, override: ov }, TOO_LONG);
    expect([count(exp, MAT), count(exp, ADD)]).toEqual([0, 0]);
  });

  it("stops without fallback, retries, or secret leaks on MCP/WeChat/network/source failures", async () => {
    for (const f of ["401", "rpc", "tool", "invalid-json"] as const) {
      const override: Opts["override"] = (u, init) => {
        if (u.pathname !== MCP) return;
        if (f === "401") return new Response(KEY, { status: 401 });
        if (bodyOf(init).params?.name !== "export_post") return;
        if (f === "rpc") return J({ error: { code: -32603, message: KEY } });
        return J({ result: { isError: f === "tool", content: [{ type: "text", text: TOKEN }] } });
      };
      const exp = f === "401" ? "Firefly MCP: HTTP 401" : /Firefly MCP/;
      const net = await failNet(DRY, { override }, exp);
      expect([count(net, TOK), net.log.mock.calls.length]).toEqual([0, 0]);
    }
    for (const path of [TOK, UP, MAT, ADD]) {
      const body = { errcode: 40001, errmsg: `${TOKEN} ${SEC}` };
      const net = mockNet({ override: (u) => (u.pathname === path ? J(body) : undefined) });
      const err = await runWeChatDraft([ID], net.options).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain("WeChat error 40001");
      noSecrets((err as Error).message);
      const addCount = path === ADD ? 0 : count(net, ADD);
      expect([count(net, path), addCount, net.log.mock.calls.length]).toEqual([1, 0, 0]);
    }
    const throwUp: Opts["override"] = (u) => {
      if (u.pathname === UP) throw new Error(u.href);
    };
    const netMsg = "WeChat image upload: network request failed";
    const netErr = await failNet([ID], { override: throwUp }, netMsg);
    expect([netErr.log.mock.calls.length, count(netErr, ADD)]).toEqual([0, 0]);
    const noCover = await failNet(DRY, { post: wp({ featured_image: null }) }, "featured image");
    expect(count(noCover, TOK)).toBe(0);
    const badImg = '<img>|<img src="file:///etc/passwd">|<img src="https://u:p@example.com/a.png">';
    for (const html of badImg.split("|"))
      expect(count(await failNet(DRY, { html }, /image/i), TOK)).toBe(0);
  });

  it("preflight rejects bad assets, cancels 20 MiB streams, and handles JPEG/WebP uploads", async () => {
    const mk = (b: BodyInit | null, i?: ResponseInit) => () => new Response(b, i);
    const broken = new ReadableStream({ start: (c) => c.error(new Error(TOKEN)) });
    const bad: [() => Response, string][] = [
      [mk("missing", { status: 404 }), "Image download: HTTP 404"],
      [mk("big", { headers: { "Content-Length": String(21 * 1024 * 1024) } }), LIMIT],
      [mk("not an image"), DECODE],
      [mk(png.subarray(0, png.length - 25)), DECODE],
      [mk(jpeg.subarray(0, jpeg.length - 2)), DECODE],
      [mk(null), READ],
      [mk(broken), READ],
    ];
    for (const [makeResp, msg] of bad) {
      const net = await failNet([ID], assetOpt(makeResp), msg);
      expect([count(net, TOK), count(net, ADD)]).toEqual([0, 0]);
    }
    const chunk = new Uint8Array(1024 * 1024);
    for (const cl of [undefined, "1"]) {
      const cancel = vi.fn();
      const pull = vi.fn((c: ReadableStreamDefaultController<Uint8Array>) => c.enqueue(chunk));
      const stream = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });
      const resp = mk(stream, { headers: cl ? { "Content-Length": cl } : {} });
      const net = await failNet([ID], assetOpt(resp), LIMIT);
      const stats = [pull.mock.calls.length, cancel.mock.calls.length, count(net, TOK)];
      expect(stats).toEqual([21, 1, 0]);
    }
    for (const bytes of [jpeg, webp]) {
      const net = mockNet(assetOpt(() => new Response(bytes)));
      await runWeChatDraft([ID], net.options);
      const file = (callsTo(net, UP)[0][1]!.body as FormData).get("media") as File;
      expect([file.type, file.name]).toEqual(["image/jpeg", "image.jpg"]);
      const uploaded = Buffer.from(await file.arrayBuffer());
      if (bytes === jpeg) expect(uploaded).toEqual(jpeg);
      else expect((await sharp(uploaded).metadata()).format).toBe("jpeg");
    }
  });
});
