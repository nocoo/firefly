import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { getDb } from "@/lib/db";
import {
  getHumanDetail,
  getSearchDetail,
  getAiBotDetail,
  getOtherBotDetail,
} from "@/data/analytics";

const DETAIL_HANDLERS = {
  human: getHumanDetail,
  search: getSearchDetail,
  ai: getAiBotDetail,
  other: getOtherBotDetail,
};
const VALID_TYPES = Object.keys(DETAIL_HANDLERS) as (keyof typeof DETAIL_HANDLERS)[];

export const GET = withApi(
  async (request) => {
    const type = request.nextUrl.searchParams.get("type") as keyof typeof DETAIL_HANDLERS | null;
    if (!type || !(type in DETAIL_HANDLERS)) {
      return errorResponse(`Invalid type. Must be one of: ${VALID_TYPES.join(", ")}`, 400);
    }
    const raw = parseInt(request.nextUrl.searchParams.get("days") ?? "", 10);
    const days = Number.isNaN(raw) ? 30 : Math.min(Math.max(raw, 1), 365);
    return jsonResponse(await DETAIL_HANDLERS[type](getDb(), days));
  },
  { logLabel: "Analytics source API error", fallbackMessage: "Failed to fetch source detail" },
);
