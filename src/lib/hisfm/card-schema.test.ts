import { describe, expect, it } from "bun:test";
import { parseHisFmCardMediaUrl, parseHisFmCardPayload } from "./card-schema";

const mockPayload = (overrides: Record<string, unknown> = {}) => ({
  v: 1,
  status: "published",
  page_url: "https://his.fm/episodes/manager-notes/same-mindset-makes-expansion-pointless",
  title: "测试播客单集",
  description: "样本描述",
  show: "his.fm",
  column: "主理人手札",
  episode_label: "主理人手札 EP.03",
  published_at: "2026-10-21T22:49:32.000Z",
  cover: {
    url: "https://f.no.mt/cover.png",
    width: 1400,
    height: 1400,
    sizes: [{ url: "https://his.fm/media/160.webp", width: 160 }],
    frame_svg: "https://his.fm/brand/frames/stillwood.svg",
  },
  theme: { name: "雾林来信", accent: "#A6AF94", ink: "#263C35", paper: "#ECEBE1" },
  duration: 558,
  audio: { url: "https://f.no.mt/audio.mp3", mime: "audio/mpeg", bytes: 8931500 },
  ...overrides,
});

describe("parseHisFmCardMediaUrl", () => {
  it.each([
    "https://f.no.mt/productions/x/audio.mp3",
    "https://his.fm/media/episode-thumbnails/x/160.webp",
  ])("accepts %s", (raw) => {
    expect(parseHisFmCardMediaUrl(raw)).toBe(new URL(raw).href);
  });

  it.each([
    "https://his.fm/safe.png 160w, https://outside.invalid/cover.png",
    "http://f.no.mt/x",
    "javascript:alert(1)",
    "https://evil.com/x",
    "https://f.no.mt:8443/x",
    "https://f.no.mt/x?q=1",
    "https://f.no.mt/x#frag",
    "https://user@f.no.mt/x",
    "https://:pass@f.no.mt/x",
    "not-a-url",
    "data:text/plain,x",
  ])("rejects %s", (url) => {
    expect(parseHisFmCardMediaUrl(url)).toBeNull();
  });
});

describe("parseHisFmCardPayload", () => {
  it("parses valid published payload with and without audio", () => {
    const full = parseHisFmCardPayload(mockPayload());
    expect(full).toMatchObject({
      audio: { mime: "audio/mpeg" },
      episode_label: "主理人手札 EP.03",
      theme: { accent: "#A6AF94" },
    });
    expect(full?.cover.sizes).toHaveLength(1);
    expect(parseHisFmCardPayload(mockPayload({ audio: undefined }))?.audio).toBeUndefined();
  });

  it.each([
    mockPayload({ status: "not_found" }),
    mockPayload({ cover: undefined }),
    { v: 2, status: "published" },
    mockPayload({ page_url: "javascript:alert(1)" }),
    mockPayload({ page_url: "http://his.fm/episodes/a/b" }),
    mockPayload({ audio: { url: "http://f.no.mt/x.mp3", mime: "audio/mpeg" } }),
    mockPayload({ cover: { url: "https://evil.com/cover.png" } }),
    mockPayload({ cover: { url: "https://f.no.mt/cover.png", frame_svg: "javascript:alert(1)" } }),
    mockPayload({
      cover: {
        url: "https://f.no.mt/cover.png",
        sizes: [{ url: "https://his.fm/safe.png 160w, https://outside.invalid/x.png", width: 160 }],
      },
    }),
  ])("returns null for invalid payload %#", (payload) => {
    expect(parseHisFmCardPayload(payload)).toBeNull();
  });
});
