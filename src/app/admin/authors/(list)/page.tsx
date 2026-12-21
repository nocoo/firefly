import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { listHumans, normalizeHumanEmail } from "@/data/entities/human";
import { getHumanAvatarUrl } from "@/lib/r2-assets";
import { hashNormalizedEmail } from "@/lib/human-profile";
import { SITE_URL } from "@/lib/seo";
import { AuthorsManager } from "@/components/admin/authors-manager";

export const metadata: Metadata = { title: "作者" };

export default async function AuthorsPage() {
  const authors = await listHumans(getDb());
  return (
    <AuthorsManager
      authors={authors.map((a) => {
        const email = normalizeHumanEmail(a.email);
        return {
          ...a,
          avatarUrl: getHumanAvatarUrl(a.id, a.avatar_version, 64),
          emailHash: email ? hashNormalizedEmail(email) : null,
        };
      })}
      siteUrl={SITE_URL}
    />
  );
}
