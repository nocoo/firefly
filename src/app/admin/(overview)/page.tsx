import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { AnalyticsDashboard } from "@/components/admin/analytics-dashboard";

export const metadata: Metadata = { title: "概览" };

export default async function AdminDashboardPage() {
  const db = getDb();
  const count = (sql: string) => db.firstOrNull<{ count: number }>(sql).then((r) => r?.count ?? 0);

  const [postCount, categoryCount, tagCount] = await Promise.all([
    count("SELECT COUNT(*) as count FROM posts WHERE status = 'published'"),
    count("SELECT COUNT(*) as count FROM categories"),
    count("SELECT COUNT(*) as count FROM tags"),
  ]);

  return <AnalyticsDashboard contentStats={{ postCount, categoryCount, tagCount }} />;
}
