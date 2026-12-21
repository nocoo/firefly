import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import {
  extractBodyText,
  extractOgMetadata,
  fetchGitHubReadmeImage,
  fetchHtml,
  resolveAndValidateHostname,
  UnfurlError,
  unfurlUrl,
  validateUrl,
} from "./unfurl";

vi.mock("node:dns", () => ({ default: { promises: { lookup: vi.fn() } } }));
import dns from "node:dns";

const mockedLookup = vi.mocked(dns.promises.lookup);
const originalFetch = globalThis.fetch;

function htmlResponse(html: string, status = 200, contentType = "text/html; charset=utf-8") {
  const bytes = new TextEncoder().encode(html);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": contentType }),
    body: new ReadableStream({
      start(c) {
        c.enqueue(bytes);
        c.close();
      },
    }),
  } as unknown as Response;
}

afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = originalFetch;
  vi.useRealTimers();
});

describe("validateUrl", () => {
  it.each(["https://example.com/page", "http://example.com", "http://172.15.0.1"])(
    "accepts public URL %s",
    (u) => {
      expect(validateUrl(u).href).toBeTruthy();
    },
  );

  it.each([
    ["not-a-url", "Invalid URL format"],
    ["file:///etc/passwd", "not permitted"],
    ["data:text/html,<h1>hi</h1>", "not permitted"],
    ["ftp://example.com", "not permitted"],
    ["http://localhost:3000", "private network"],
    ["http://127.0.0.1", "private network"],
    ["http://10.0.0.1", "private network"],
    ["http://0.0.0.0", "private network"],
    ["http://172.16.0.1", "private network"],
    ["http://172.31.255.255", "private network"],
    ["http://192.168.1.1", "private network"],
    ["http://169.254.0.1", "private network"],
    ["http://[::]", "private network"],
    ["http://[::1]", "private network"],
    ["http://[fc00::1]", "private network"],
    ["http://[fd12::1]", "private network"],
  ])("rejects %s with 400 (%s)", (u, msg) => {
    expect(() => validateUrl(u)).toThrow(UnfurlError);
    expect(() => validateUrl(u)).toThrow(msg);
    try {
      validateUrl(u);
    } catch (e) {
      expect((e as UnfurlError).statusCode).toBe(400);
    }
  });
});

describe("resolveAndValidateHostname", () => {
  beforeEach(() => {
    mockedLookup.mockReset();
  });

  it("passes public IPs and skips IP literals", async () => {
    mockedLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }] as never);
    await expect(resolveAndValidateHostname("example.com")).resolves.toBeUndefined();
    await expect(resolveAndValidateHostname("93.184.216.34")).resolves.toBeUndefined();
    await expect(resolveAndValidateHostname("[2001:db8::1]")).resolves.toBeUndefined();
    expect(mockedLookup).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["127.0.0.1", 4],
    ["10.0.0.1", 4],
    ["192.168.1.1", 4],
    ["172.16.0.1", 4],
    ["::ffff:192.168.1.1", 6],
    ["::1", 6],
    ["fc00::1", 6],
  ])("rejects domain resolving to private IP %s", async (address, family) => {
    mockedLookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address, family },
    ] as never);
    await expect(resolveAndValidateHostname("evil.com")).rejects.toThrow(
      "resolves to private network",
    );
  });

  it("wraps DNS errors, non-Error throws, and timeouts as 400", async () => {
    mockedLookup.mockRejectedValueOnce(new Error("ENOTFOUND"));
    await expect(resolveAndValidateHostname("bad.example")).rejects.toThrow(
      "DNS resolution failed: ENOTFOUND",
    );

    mockedLookup.mockRejectedValueOnce("raw-err");
    await expect(resolveAndValidateHostname("bad.example")).rejects.toThrow(
      "DNS resolution failed: DNS resolution failed",
    );

    vi.useFakeTimers();
    mockedLookup.mockReturnValue(new Promise(() => {}) as never);
    const p = resolveAndValidateHostname("slow.example");
    const assertion = expect(p).rejects.toThrow("DNS timeout");
    await vi.advanceTimersByTimeAsync(5_001);
    await assertion;
  });
});

describe("extractOgMetadata & extractBodyText", () => {
  it("extracts OG tags in any attribute order, falls back to meta description, and decodes entities", () => {
    const html = `<html><head>
      <title>Page &amp; Title</title>
      <meta content="OG &quot;Title&quot;" property="og:title">
      <meta name="description" content='Desc &apos;single&apos;'>
      <meta property="og:image" content="https://cdn.example.com/a.png">
    </head></html>`;
    expect(extractOgMetadata(html)).toEqual({
      ogTitle: 'OG "Title"',
      ogDescription: "Desc 'single'",
      ogImage: "https://cdn.example.com/a.png",
      pageTitle: "Page & Title",
    });
    expect(extractOgMetadata("<html></html>")).toEqual({
      ogTitle: null,
      ogDescription: null,
      ogImage: null,
      pageTitle: null,
    });
  });

  it("prefers og:description over meta description", () => {
    const html =
      '<meta name="description" content="Fallback"><meta property="og:description" content="OG">';
    expect(extractOgMetadata(html).ogDescription).toBe("OG");
  });

  it("strips scripts/styles/tags with spaces, decodes entities, and truncates at 3000 chars", () => {
    const html =
      "<script>bad()</script><style>.a{}</style><noscript>no</noscript><p>Hello &amp; <b>world</b></p><p>Next</p>";
    expect(extractBodyText(html)).toBe("Hello & world Next");
    expect(extractBodyText(`<p>${"a".repeat(5000)}</p>`).length).toBe(3000);
  });
});

describe("fetchHtml", () => {
  beforeEach(() => {
    mockedLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }] as never);
  });

  it("follows valid redirects and returns HTML", async () => {
    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce({
        status: 301,
        headers: new Headers({ location: "/final" }),
      })
      .mockResolvedValueOnce(htmlResponse("<p>Done</p>"));
    expect(await fetchHtml("https://example.com/start")).toBe("<p>Done</p>");
  });

  it("caps oversized response body at 2 MB", async () => {
    const chunk = new Uint8Array(1024 * 1024).fill(65);
    let n = 0;
    const cancel = vi.fn();
    (globalThis as { fetch: unknown }).fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/html" }),
      body: {
        getReader: () => ({
          read: async () => (n++ < 3 ? { done: false, value: chunk } : { done: true }),
          cancel,
        }),
      },
    });
    const text = await fetchHtml("https://example.com/huge");
    expect(text.length).toBe(2 * 1024 * 1024);
    expect(cancel).toHaveBeenCalled();
  });

  it("rejects redirect to private IP, missing Location, too many redirects, non-OK, non-HTML, empty body, and network/timeout errors", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn().mockResolvedValueOnce({
      status: 302,
      headers: new Headers({ location: "http://127.0.0.1/secret" }),
    });
    await expect(fetchHtml("https://example.com")).rejects.toThrow("private network");

    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce({ status: 302, headers: new Headers() });
    await expect(fetchHtml("https://example.com")).rejects.toThrow(
      "Redirect without Location header",
    );

    (globalThis as { fetch: unknown }).fetch = vi.fn().mockResolvedValue({
      status: 302,
      headers: new Headers({ location: "https://example.com/loop" }),
    });
    await expect(fetchHtml("https://example.com/loop")).rejects.toThrow("Too many redirects");

    (globalThis as { fetch: unknown }).fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      headers: new Headers({ "content-type": "text/html" }),
    });
    await expect(fetchHtml("https://example.com")).rejects.toThrow("HTTP 404");

    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce(htmlResponse("{}", 200, "application/json"));
    await expect(fetchHtml("https://example.com")).rejects.toThrow("Unsupported content type");

    (globalThis as { fetch: unknown }).fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers(),
    });
    await expect(fetchHtml("https://example.com")).rejects.toThrow("none");

    (globalThis as { fetch: unknown }).fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "text/html" }),
      body: null,
    });
    await expect(fetchHtml("https://example.com")).rejects.toThrow("No response body");

    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNREFUSED"));
    await expect(fetchHtml("https://example.com")).rejects.toThrow("ECONNREFUSED");

    (globalThis as { fetch: unknown }).fetch = vi.fn().mockRejectedValueOnce("non-error");
    await expect(fetchHtml("https://example.com")).rejects.toThrow("Unknown fetch error");

    vi.useFakeTimers();
    (globalThis as { fetch: unknown }).fetch = vi.fn((_u, init) => {
      return new Promise((_res, rej) => {
        (init?.signal as AbortSignal)?.addEventListener("abort", () =>
          rej(new Error("AbortError")),
        );
      });
    }) as unknown as typeof fetch;
    const p = fetchHtml("https://example.com/slow");
    const assertion = expect(p).rejects.toThrow("AbortError");
    await vi.advanceTimersByTimeAsync(10_001);
    await assertion;
  });
});

describe("fetchGitHubReadmeImage", () => {
  it("resolves absolute and relative images across main/master and ignores non-repos", async () => {
    expect(await fetchGitHubReadmeImage("https://example.com/a/b")).toBeNull();
    expect(await fetchGitHubReadmeImage("https://github.com/settings/profile")).toBeNull();

    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, text: async () => "![demo](https://img.test/a.png)" });
    expect(await fetchGitHubReadmeImage("https://github.com/u/repo.git")).toBe(
      "https://img.test/a.png",
    );

    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, text: async () => "![s](./docs/pic.png)" });
    expect(await fetchGitHubReadmeImage("https://github.com/u/repo")).toBe(
      "https://raw.githubusercontent.com/u/repo/master/docs/pic.png",
    );

    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, text: async () => "No images here" })
      .mockRejectedValueOnce(new Error("timeout"));
    expect(await fetchGitHubReadmeImage("https://github.com/u/repo")).toBeNull();
  });
});

describe("unfurlUrl", () => {
  beforeEach(() => {
    mockedLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }] as never);
  });

  it("extracts metadata, resolves relative og:image, and skips GitHub README when og:image exists", async () => {
    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce(
        htmlResponse(
          '<title>T</title><meta property="og:title" content="OG"><meta property="og:image" content="/img/og.png"><p>Hello</p>',
        ),
      );
    const res = await unfurlUrl("https://example.com/post");
    expect(res).toEqual({
      url: "https://example.com/post",
      ogTitle: "OG",
      ogDescription: null,
      ogImage: "https://example.com/img/og.png",
      pageTitle: "T",
      bodyText: "T Hello",
      readmeImage: null,
    });
  });

  it("falls back to GitHub README image when og:image is absent", async () => {
    (globalThis as { fetch: unknown }).fetch = vi
      .fn()
      .mockResolvedValueOnce(htmlResponse("<title>Repo</title><p>Body</p>"))
      .mockResolvedValueOnce({ ok: true, text: async () => "![shot](assets/shot.png)" });
    const res = await unfurlUrl("https://github.com/u/repo");
    expect(res.ogImage).toBeNull();
    expect(res.readmeImage).toBe("https://raw.githubusercontent.com/u/repo/main/assets/shot.png");
  });
});
