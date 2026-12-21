import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { unfurlUrl, UnfurlError } from "@/services/unfurl";

export const POST = withApi(
  async (request) => {
    const { url: rawUrl } = (await request.json()) as { url?: string };
    const url = rawUrl?.trim();
    if (!url) return errorResponse("url is required");

    const raw = await unfurlUrl(url);
    return jsonResponse({
      url,
      title: raw.ogTitle ?? raw.pageTitle ?? new URL(url).hostname,
      description: raw.ogDescription ?? "",
      image: raw.ogImage ?? raw.readmeImage ?? null,
      bodyText: raw.bodyText,
    });
  },
  {
    onError: (err) =>
      err instanceof UnfurlError ? errorResponse(err.message, err.statusCode) : null,
  },
);
