import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getHumanById } from "@/data/entities/human";
import { getHumanAvatarUrl } from "@/lib/r2-assets";
import { AuthorForm } from "@/components/admin/author-form";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (id === "new") return { title: "创建作者" };
  const author = await getHumanById(getDb(), id);
  return { title: author?.name ? `编辑：${author.name}` : "编辑作者" };
}

export default async function AuthorEditPage({ params }: Props) {
  const { id } = await params;
  const isNew = id === "new";
  const author = isNew ? null : await getHumanById(getDb(), id);
  if (!isNew && !author) notFound();

  const avatarUrl = author ? getHumanAvatarUrl(author.id, author.avatar_version, 80) : null;
  return <AuthorForm author={author} initialAvatarUrl={avatarUrl} />;
}
