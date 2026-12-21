import { buildSiteSummaryMarkdown } from "@/app/api/_lib/site-summary";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";

export async function GET() {
  const markdown = await buildSiteSummaryMarkdown();
  return new Response(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "x-markdown-tokens": String(Math.ceil(markdown.length / 4)),
      "Cache-Control": PUBLIC_CONTENT_CACHE_CONTROL,
    },
  });
}
