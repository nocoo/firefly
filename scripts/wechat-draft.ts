#!/usr/bin/env bun
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { load } from "cheerio";
import { parseEnv } from "node:util";
import sharp from "sharp";
import { z } from "zod";
import { renderPostExport } from "../src/lib/post-export";
import { postPath } from "../src/lib/seo";

const SITE = "https://lizheng.blog";
const WX = "https://api.weixin.qq.com";
const MAX_DL = 20 * 1024 * 1024;
const MAX_IMG = 1024 * 1024;
const USAGE =
  "Usage: bun scripts/wechat-draft.ts <post id or slug> [--dry-run] [--source-url <url>]";
const strNull = z.string().nullable();
const postSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  content: z.string(),
  excerpt: strNull,
  featured_image: strNull,
  reference_url: strNull,
  reference_title: strNull,
  reference_description: strNull,
  reference_image: strNull,
  status: z.enum(["draft", "published", "private", "archived"]),
  published_at: z.number().int().nullish(),
  canonical_url: strNull.optional(),
});

interface RunOptions {
  env?: Readonly<Record<string, string | undefined>>;
  credentialsPath?: string;
  fetch?: typeof fetch;
  log?: (message: string) => void;
}
interface ImageAsset {
  bytes: Uint8Array<ArrayBuffer>;
  type: string;
  filename: string;
}
class DraftError extends Error {}

function check<T>(schema: z.ZodType<T>, data: unknown, op: string): T {
  const r = schema.safeParse(data);
  if (!r.success) throw new DraftError(`${op}: invalid response`);
  return r.data;
}

async function req(fetcher: typeof fetch, url: string, init: RequestInit, op: string) {
  let res: Response;
  try {
    res = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(30_000), ...init });
  } catch {
    throw new DraftError(`${op}: network request failed`);
  }
  if (!res.ok) throw new DraftError(`${op}: HTTP ${res.status}`);
  return res;
}

async function reqJson(fetcher: typeof fetch, url: string, init: RequestInit, op: string) {
  const res = await req(fetcher, url, init, op);
  try {
    return check(z.record(z.string(), z.unknown()), await res.json(), op);
  } catch (e) {
    if (e instanceof DraftError) throw e;
    throw new DraftError(`${op}: invalid JSON response`);
  }
}

async function loadCreds(env: Readonly<Record<string, string | undefined>>, credPath: string) {
  let file: NodeJS.Dict<string> = {};
  if (!env.WECHAT_APPID || !env.WECHAT_APPSECRET) {
    try {
      file = parseEnv(await readFile(credPath, "utf8"));
    } catch (e) {
      if (!(e instanceof Error && "code" in e && e.code === "ENOENT")) {
        throw new DraftError("Could not read WeChat credentials file");
      }
    }
  }
  const appid = env.WECHAT_APPID || file.WECHAT_APPID;
  const secret = env.WECHAT_APPSECRET || file.WECHAT_APPSECRET;
  if (!appid || !secret) throw new DraftError("WECHAT_APPID and WECHAT_APPSECRET are required");
  return { appid, secret };
}

function httpUrl(raw: string, msg: string, base?: string, allowCreds = false): string {
  let u: URL;
  try {
    u = base ? new URL(raw, base) : new URL(raw);
  } catch {
    throw new DraftError(msg);
  }
  if (!["http:", "https:"].includes(u.protocol) || (!allowCreds && (u.username || u.password))) {
    throw new DraftError(msg);
  }
  return u.href;
}

const imgUrl = (src: string, base: string) =>
  httpUrl(src, "Article images must use HTTP(S) URLs without credentials", base);
const srcUrl = (v: string) =>
  httpUrl(v, "Source URL must be an absolute HTTP(S) URL without credentials");

function validateDraft(a: { title: string; author: string; digest: string; content: string }) {
  for (const [k, max] of [
    ["title", 32],
    ["author", 16],
    ["digest", 120],
  ] as const) {
    const n = [...a[k]].length;
    if (n > max) throw new DraftError(`WeChat draft ${k} exceeds ${max} characters (${n})`);
  }
  const n = [...a.content].length;
  if (n >= 20_000) {
    throw new DraftError(`WeChat draft content must be fewer than 20000 characters (${n})`);
  }
}

async function downloadImage(fetcher: typeof fetch, url: string): Promise<ImageAsset> {
  const res = await req(fetcher, url, { redirect: "follow" }, "Image download");
  if (Number(res.headers.get("content-length")) > MAX_DL) {
    await res.body?.cancel().catch(() => undefined);
    throw new DraftError("Image exceeds the 20 MiB download limit");
  }
  const reader = res.body?.getReader();
  if (!reader) throw new DraftError("Could not read image download");
  const chunks: Uint8Array[] = [];
  let len = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      len += value.byteLength;
      if (len > MAX_DL) {
        await reader.cancel().catch(() => undefined);
        throw new DraftError("Image exceeds the 20 MiB download limit");
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof DraftError) throw e;
    throw new DraftError("Could not read image download");
  } finally {
    reader.releaseLock();
  }
  let bytes = new Uint8Array(len);
  let off = 0;
  for (const c of chunks) {
    bytes.set(c, off);
    off += c.byteLength;
  }
  try {
    const img = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "warning" });
    const { format } = await img.metadata();
    if ((format === "jpeg" || format === "png") && bytes.byteLength < MAX_IMG) {
      await img.stats();
      const png = format === "png";
      return {
        bytes,
        type: png ? "image/png" : "image/jpeg",
        filename: png ? "image.png" : "image.jpg",
      };
    }
    const resize = { width: 1600, height: 1600, fit: "inside" as const, withoutEnlargement: true };
    bytes = new Uint8Array(
      await img
        .rotate()
        .resize(resize)
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 80 })
        .toBuffer(),
    );
  } catch {
    throw new DraftError("Image could not be decoded or converted for WeChat");
  }
  if (bytes.byteLength >= MAX_IMG) {
    throw new DraftError("Converted image exceeds the 1 MiB WeChat body-image limit");
  }
  return { bytes, type: "image/jpeg", filename: "image.jpg" };
}

export async function runWeChatDraft(args: string[], options: RunOptions = {}) {
  let id: string | undefined;
  let dryRun = false;
  let sourceOverride: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--dry-run" && !dryRun) dryRun = true;
    else if (
      a === "--source-url" &&
      sourceOverride === undefined &&
      args[i + 1] &&
      !args[i + 1].startsWith("--")
    ) {
      sourceOverride = srcUrl(args[++i]);
    } else if (!a.startsWith("--") && id === undefined && a.trim()) id = a;
    else throw new DraftError(USAGE);
  }
  if (!id) throw new DraftError(USAGE);
  const env = options.env ?? process.env;
  const fetcher = options.fetch ?? fetch;
  const log = options.log ?? console.log;
  const key = env.MCP_FIREFLY_API_KEY;
  if (!key) throw new DraftError("MCP_FIREFLY_API_KEY is required");
  const creds = await loadCreds(
    env,
    options.credentialsPath ?? join(homedir(), ".config/wechat/credentials.env"),
  );
  let rpcId = 0;

  const rpc = async (method: string, params: Record<string, unknown>) => {
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      Accept: "application/json, text/event-stream",
      Origin: SITE,
    };
    const body = JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params });
    const data = await reqJson(
      fetcher,
      `${SITE}/api/mcp`,
      { method: "POST", headers, body },
      "Firefly MCP",
    );
    if (data.error) throw new DraftError("Firefly MCP: JSON-RPC request failed");
    return data.result;
  };

  const callTool = async (name: string, toolArgs: Record<string, unknown>) => {
    const schema = z.object({
      isError: z.boolean().optional(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
    });
    const r = check(
      schema,
      await rpc("tools/call", { name, arguments: toolArgs }),
      "Firefly MCP tool",
    );
    if (r.isError) throw new DraftError(`Firefly MCP: ${name} failed`);
    const text = r.content.find((i) => i.type === "text")?.text;
    if (!text) throw new DraftError("Firefly MCP: missing tool result");
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new DraftError("Firefly MCP: invalid tool JSON");
    }
  };

  const toolsSchema = z.object({ tools: z.array(z.object({ name: z.string() })) });
  const { tools } = check(toolsSchema, await rpc("tools/list", {}), "Firefly MCP tool list");
  const byId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
  const post = check(
    postSchema,
    await callTool("get_post", byId ? { id } : { slug: id }),
    "Firefly post",
  );
  const renderedLocally = !tools.some((t) => t.name === "export_post");
  const exportSchema = z.object({
    id: z.literal(post.id),
    slug: z.literal(post.slug),
    format: z.literal("wechat"),
    html: z.string().min(1),
  });
  const html = renderedLocally
    ? renderPostExport(post, "wechat").html
    : check(
        exportSchema,
        await callTool("export_post", { id: post.id, format: "wechat" }),
        "Firefly export",
      ).html;
  if (!post.featured_image)
    throw new DraftError("Post needs a featured image for the WeChat draft cover");

  const publicUrl =
    post.status === "published" && post.published_at
      ? srcUrl(post.canonical_url ?? `${SITE}${postPath(post.slug, post.published_at)}`)
      : undefined;
  const sourceUrl = sourceOverride ?? publicUrl;
  const imgBase = publicUrl ?? `${SITE}/`;
  const $ = load(html, null, false);
  const article = {
    title: post.title,
    author: "李老板",
    digest: post.excerpt ?? "",
    content: $.html(),
    ...(sourceUrl ? { content_source_url: sourceUrl } : {}),
  };
  validateDraft(article);

  const imgSrcs = new Set<string>();
  $("img").each((_, el) => {
    const src = $(el).attr("src");
    if (!src) throw new DraftError("Article contains an image without src");
    imgSrcs.add(imgUrl(src, imgBase));
  });
  const coverUrl = imgUrl(post.featured_image, imgBase);
  imgSrcs.add(coverUrl);
  const images = new Map<string, ImageAsset>();
  for (const url of imgSrcs) images.set(url, await downloadImage(fetcher, url));

  const wechat = async (path: string, init: RequestInit, op: string) => {
    const data = await reqJson(fetcher, `${WX}${path}`, { method: "POST", ...init }, op);
    const { errcode } = check(z.object({ errcode: z.number().int().optional() }), data, op);
    if (errcode) throw new DraftError(`${op}: WeChat error ${errcode}`);
    return data;
  };

  const jsonPost = (payload: unknown): RequestInit => ({
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const tok = await wechat(
    "/cgi-bin/stable_token",
    jsonPost({ grant_type: "client_credential", ...creds, force_refresh: false }),
    "WeChat authentication",
  );
  const token = check(z.string().min(1), tok.access_token, "WeChat authentication");

  if (dryRun) {
    const htmlPath = join(await mkdtemp(join(tmpdir(), "firefly-wechat-")), "article.html");
    await writeFile(htmlPath, html, { mode: 0o600 });
    const mode = renderedLocally ? "local shared formatter" : "MCP export_post";
    log(`Dry run: ${mode}; ${images.size} image(s) validated; no WeChat uploads or draft writes`);
    log(`HTML: ${htmlPath}`);
    return { dryRun: true as const, htmlPath, renderedLocally };
  }

  const upload = async (path: string, url: string, field: "url" | "media_id") => {
    const img = images.get(url);
    if (!img) throw new DraftError("Image was not validated before upload");
    const form = new FormData();
    form.append("media", new Blob([img.bytes], { type: img.type }), img.filename);
    const sep = path.includes("?") ? "&" : "?";
    const data = await wechat(
      `${path}${sep}access_token=${encodeURIComponent(token)}`,
      { body: form },
      "WeChat image upload",
    );
    return check(z.string().min(1), data[field], "WeChat image upload");
  };

  const uploadedMap = new Map<string, string>();
  for (const el of $("img").toArray()) {
    const img = $(el);
    const url = imgUrl(img.attr("src") ?? "", imgBase);
    let uploaded = uploadedMap.get(url);
    if (!uploaded) {
      const value = await upload("/cgi-bin/media/uploadimg", url, "url");
      uploaded = httpUrl(value, "WeChat image upload: invalid image URL", undefined, true);
      uploadedMap.set(url, uploaded);
    }
    img
      .attr("src", uploaded)
      .removeAttr("srcset")
      .removeAttr("sizes")
      .removeAttr("data-original-src");
  }
  article.content = $.html();
  validateDraft(article);
  const thumbId = await upload("/cgi-bin/material/add_material?type=image", coverUrl, "media_id");
  const draft = await wechat(
    `/cgi-bin/draft/add?access_token=${encodeURIComponent(token)}`,
    jsonPost({ articles: [{ ...article, thumb_media_id: thumbId }] }),
    "WeChat draft creation",
  );
  const mediaId = check(z.string().min(1), draft.media_id, "WeChat draft creation");
  log(`media_id: ${mediaId}`);
  return { dryRun: false as const, mediaId, renderedLocally };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runWeChatDraft(process.argv.slice(2)).catch((e: unknown) => {
    console.error(e instanceof DraftError ? e.message : "WeChat draft operation failed");
    process.exitCode = 1;
  });
}
