import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getAiAgentById } from "@/data/entities/ai-agent";
import { listCategories } from "@/data/entities/category";
import { AiAgentForm } from "@/components/admin/ai-agent-form";
import { getAgentAvatarUrl } from "@/lib/r2-assets";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (id === "new") return { title: "创建代理" };
  const agent = await getAiAgentById(getDb(), id);
  return { title: agent?.name ? `编辑：${agent.name}` : "编辑代理" };
}

export default async function AiAgentEditPage({ params }: Props) {
  const { id } = await params;
  const db = getDb();
  const isNew = id === "new";
  const [agent, categories] = await Promise.all([
    isNew ? null : getAiAgentById(db, id),
    listCategories(db),
  ]);
  if (!isNew && !agent) notFound();

  const avatarUrl = agent ? getAgentAvatarUrl(agent.id, agent.avatar_version, 128) : null;
  return <AiAgentForm agent={agent} categories={categories} initialAvatarUrl={avatarUrl} />;
}
