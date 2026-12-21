import { buildSiteSummaryMarkdown } from "@/app/api/_lib/site-summary";

export async function GET() {
  return new Response(await buildSiteSummaryMarkdown(), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400",
    },
  });
}
