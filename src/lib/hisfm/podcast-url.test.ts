import { describe, expect, it } from "bun:test";
import {
  HISFM_EPISODE_URL_RE,
  isValidPodcastEpisodeUrl,
  PODCAST_URL_ERROR,
  validatePodcastEpisodeUrl,
} from "./podcast-url";

describe("HISFM_EPISODE_URL_RE", () => {
  it.each([
    "https://his.fm/episodes/manager-notes/same-mindset-makes-expansion-pointless",
    "https://his.fm/episodes/manager-notes/what-the-reorg-did-not-write",
    "https://his.fm/episodes/manager-notes/slug-with-trailing/",
  ])("accepts canonical episode URL %s", (url) => {
    expect(HISFM_EPISODE_URL_RE.test(url)).toBe(true);
    expect(validatePodcastEpisodeUrl(url)).toBeNull();
    expect(isValidPodcastEpisodeUrl(url)).toBe(true);
  });

  it.each([
    null,
    undefined,
    42,
    "https://user@his.fm/episodes/a/b",
    "https://his.fm:8443/episodes/a/b",
    "https://his.fm/episodes/a/b?x=1",
    "https://his.fm/episodes/a/b#frag",
    "https://his.fm/episodes/a/../b",
    "https://his.fm/episodes/a%2f../b",
    "http://his.fm/episodes/a/b",
    "https://www.his.fm/episodes/a/b",
    "https://his.fm/podcast/a/b",
    "https://his.fm/episodes/only-one",
    "https://evil.com/episodes/a/b",
    "not-a-url",
    "https://his.fm/episodes/UPPER/slug",
    "https://his.fm/episodes/col/slug_under",
    `https://his.fm/episodes/a/b${"\ud800"}`,
  ])("rejects invalid input %s without throwing", (input) => {
    expect(() => validatePodcastEpisodeUrl(input)).not.toThrow();
    expect(validatePodcastEpisodeUrl(input)).toBe(PODCAST_URL_ERROR);
  });
});
