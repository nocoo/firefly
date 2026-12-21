import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { getR2PublicUrl } from "@/lib/r2-client";
import { listMedia, listMediaYears } from "@/data/entities/media";
import { MediaLibrary } from "@/components/admin/media-library";

export const metadata: Metadata = { title: "媒体库" };

export default async function AdminMediaPage() {
  const db = getDb();
  const base = getR2PublicUrl();
  const [{ media, total }, yearCounts] = await Promise.all([
    listMedia(db, { page: 1, pageSize: 120 }),
    listMediaYears(db),
  ]);
  return (
    <MediaLibrary
      initialMedia={media.map((m) => ({ ...m, url: `${base}/${m.r2_key}` }))}
      initialTotal={total}
      initialYearCounts={yearCounts}
    />
  );
}
