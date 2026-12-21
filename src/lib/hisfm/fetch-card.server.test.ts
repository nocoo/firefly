import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

vi.mock("server-only", () => ({}));
const cacheFn = vi.fn((fn: () => Promise<unknown>) => fn);
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => Promise<unknown>) => cacheFn(fn) }));

import {
  fetchHisFmCardForCache,
  HisFmCardCacheMissError,
  loadHisFmPodcastCard,
} from "./fetch-card.server";

const EPISODE = "https://his.fm/episodes/manager-notes/same-mindset-makes-expansion-pointless";
const okPayload = () => ({
  v: 1,
  status: "published",
  page_url: EPISODE,
  title: "测试播客单集",
  cover: { url: "https://f.no.mt/cover.png" },
  audio: { url: "https://f.no.mt/audio.mp3", mime: "audio/mpeg" },
});
const jsonRes = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe("hisfm fetch-card.server", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    cacheFn.mockImplementation((fn: () => Promise<unknown>) => fn);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([{ ok: false, status: 404 }, jsonRes({ v: 1, status: "not_found" })])(
    "fetchHisFmCardForCache returns null for definitive not-found %#",
    async (res) => {
      fetchMock.mockResolvedValueOnce(res);
      expect(await fetchHisFmCardForCache(EPISODE)).toBeNull();
    },
  );

  it.each([
    () => fetchMock.mockResolvedValueOnce({ ok: false, status: 503 }),
    () =>
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError("bad");
        },
      }),
    () => fetchMock.mockResolvedValueOnce(jsonRes({ v: 1, status: "published", title: "x" })),
    () => fetchMock.mockRejectedValueOnce(new DOMException("Aborted", "AbortError")),
    () => fetchMock.mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError")),
    () => fetchMock.mockRejectedValueOnce("socket closed"),
  ])(
    "fetchHisFmCardForCache throws HisFmCardCacheMissError for transient failure %#",
    async (setup) => {
      setup();
      await expect(fetchHisFmCardForCache(EPISODE)).rejects.toBeInstanceOf(HisFmCardCacheMissError);
    },
  );

  it("loads card with redirect=error and swallows invalid inputs or cache/fetch failures", async () => {
    fetchMock.mockResolvedValueOnce(jsonRes(okPayload()));
    expect((await loadHisFmPodcastCard(EPISODE))?.title).toBe("测试播客单集");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("his.fm/api/card?url="),
      expect.objectContaining({ redirect: "error" }),
    );

    fetchMock.mockReset();
    for (const bad of [null, "   ", 42 as unknown as string, "https://example.com/x"]) {
      expect(await loadHisFmPodcastCard(bad)).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    expect(await loadHisFmPodcastCard(EPISODE)).toBeNull();

    fetchMock.mockRejectedValueOnce(new TypeError("redirected"));
    expect(await loadHisFmPodcastCard(EPISODE)).toBeNull();

    cacheFn.mockImplementationOnce(() => () => Promise.reject(new Error("cache down")));
    expect(await loadHisFmPodcastCard(EPISODE)).toBeNull();
  });
});
