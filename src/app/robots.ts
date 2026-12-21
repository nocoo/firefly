import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { SITE_URL } from "@/lib/seo";

export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  return {
    // Keep a single wildcard group; bot-specific groups replace wildcard disallow rules per spec.
    rules: [
      { userAgent: "*", allow: ["/", "/api/favicon"], disallow: ["/api/", "/admin/", "/login"] },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
