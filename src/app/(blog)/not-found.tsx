import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listPosts } from "@/data/public-content";
import { NotFoundContent } from "@/components/blog/not-found-content";

// Turbopack binds root not-found.tsx onto top-level route-group layouts;
// defining (blog)/not-found.tsx avoids nesting a second blog shell inside (blog)/layout.tsx.
export default async function BlogNotFound() {
  await connection();
  const db = getDb();
  const listing = await listPosts(db, { status: "published", page: 1, pageSize: 5 }).catch(() => ({
    posts: [],
    total: 0,
  }));

  return <NotFoundContent recent={listing.posts} />;
}
