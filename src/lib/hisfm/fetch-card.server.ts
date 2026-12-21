import "server-only";

import { unstable_cache } from "next/cache";
import { type HisFmPublishedCard, parseHisFmCardPayload } from "@/lib/hisfm/card-schema";
import { isValidPodcastEpisodeUrl } from "@/lib/hisfm/podcast-url";

const HISFM_CARD_API = "https://his.fm/api/card";
const REVALIDATE_SECONDS = 300;
const FETCH_TIMEOUT_MS = 3_000;
export const HISFM_PODCAST_CARD_CACHE_TAG = "hisfm-podcast-card";

const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class HisFmCardCacheMissError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HisFmCardCacheMissError";
  }
}

export async function fetchHisFmCardForCache(
  podcastUrl: string,
): Promise<HisFmPublishedCard | null> {
  try {
    const response = await fetch(`${HISFM_CARD_API}?url=${encodeURIComponent(podcastUrl)}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: "application/json" },
      redirect: "error",
      next: { revalidate: REVALIDATE_SECONDS },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new HisFmCardCacheMissError(`hisfm card HTTP ${response.status}`);

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new HisFmCardCacheMissError("hisfm card invalid JSON");
    }

    if (
      typeof json === "object" &&
      json !== null &&
      "v" in json &&
      (json as { status?: unknown }).status === "not_found"
    ) {
      return null;
    }

    const card = parseHisFmCardPayload(json);
    if (!card) throw new HisFmCardCacheMissError("hisfm card invalid published payload");
    return card;
  } catch (err) {
    if (err instanceof HisFmCardCacheMissError) throw err;
    if (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError")) {
      throw new HisFmCardCacheMissError("hisfm card fetch timeout");
    }
    throw new HisFmCardCacheMissError(errMsg(err));
  }
}

export async function loadHisFmPodcastCard(
  podcastUrl: string | null | undefined,
): Promise<HisFmPublishedCard | null> {
  const trimmed = typeof podcastUrl === "string" ? podcastUrl.trim() : "";
  if (!trimmed) return null;
  if (!isValidPodcastEpisodeUrl(trimmed)) {
    console.warn(`[hisfm] invalid podcast_url on post: ${trimmed}`);
    return null;
  }
  try {
    return await unstable_cache(() => fetchHisFmCardForCache(trimmed), ["hisfm-card-v1", trimmed], {
      revalidate: REVALIDATE_SECONDS,
      tags: [HISFM_PODCAST_CARD_CACHE_TAG],
    })();
  } catch (err) {
    console.warn(`[hisfm] card cache miss for ${trimmed}: ${errMsg(err)}`);
    return null;
  }
}
