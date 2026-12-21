import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getPostBySlug } from "@/data/public-content";
import { SITE_URL, postPath, formatDateISO, extractYearMonth } from "@/lib/seo";
import { PUBLIC_CONTENT_CACHE_CONTROL } from "@/lib/public-http-cache";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ year: string; month: string; slug: string }> },
) {
  const { year, month, slug } = await params;
  const post = await getPostBySlug(getDb(), slug);
  if (!post) return new NextResponse("Not found", { status: 404 });

  if (post.published_at) {
    const expected = extractYearMonth(post.published_at);
    if (year !== expected.year || month !== expected.month) {
      return new NextResponse("Not found", { status: 404 });
    }
  }

  const meta = [
    post.published_at && `Date: ${formatDateISO(post.published_at)}`,
    post.category_name && `Category: ${post.category_name}`,
    `URL: ${SITE_URL}${postPath(post.slug, post.published_at)}`,
  ].filter(Boolean);

  const lines = [
    `# ${post.title}`,
    "",
    ...(post.excerpt ? [`> ${post.excerpt}`, ""] : []),
    meta.join(" | "),
    "",
    "---",
    "",
    post.content,
  ];
  const markdown = lines.join("\n");

  return new NextResponse(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "x-markdown-tokens": String(Math.ceil(markdown.length / 4)),
      "Cache-Control": PUBLIC_CONTENT_CACHE_CONTROL,
    },
  });
}
