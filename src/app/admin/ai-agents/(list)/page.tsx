import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { listAiAgents } from "@/data/entities/ai-agent";
import { listCategories } from "@/data/entities/category";
import { AiAgentsManager } from "@/components/admin/ai-agents-manager";
import { SITE_URL } from "@/lib/seo";
import { getAgentAvatarUrl } from "@/lib/r2-assets";

export const metadata: Metadata = { title: "AI 代理作者" };

export default async function AiAgentsPage() {
  const db = getDb();
  const [agents, categories] = await Promise.all([listAiAgents(db), listCategories(db)]);
  return (
    <AiAgentsManager
      agents={agents.map((a) => ({
        ...a,
        avatarUrl: getAgentAvatarUrl(a.id, a.avatar_version, 64),
      }))}
      categories={categories}
      mcpUrl={`${SITE_URL}/api/mcp`}
    />
  );
}
