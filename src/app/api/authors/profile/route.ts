import { getDb } from "@/lib/db";
import { jsonResponse, withApi } from "@/lib/api";
import { listPublicHumans } from "@/data/entities/human";
import { findPublicProfile, parseProfileQuery } from "@/lib/human-profile";

export const GET = withApi(async (request) => {
  const sp = new URL(request.url).searchParams;
  const lookup = parseProfileQuery(sp.get("email"), sp.get("hash"));
  if (lookup.kind === "none") return jsonResponse({ name: null, avatar: null });
  return jsonResponse(findPublicProfile(await listPublicHumans(getDb()), lookup));
});
