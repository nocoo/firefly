import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { getDb } from "@/lib/db";
import { getPostById, getPostTags } from "@/data/entities/post";
import { listCommentsByPost, buildCommentTree } from "@/data/entities/comment";
import { PostForm } from "@/components/admin/post-form";
import { Comments } from "@/components/blog/comments";
import { loadPostFormData } from "../../_shared";

interface EditPostPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: EditPostPageProps): Promise<Metadata> {
  const post = await getPostById(getDb(), (await params).id);
  return { title: post?.title ? `编辑：${post.title}` : "编辑文章" };
}

export default async function EditPostPage({ params }: EditPostPageProps) {
  const { id } = await params;
  const db = getDb();
  const [post, postTags, comments, formData] = await Promise.all([
    getPostById(db, id),
    getPostTags(db, id),
    listCommentsByPost(db, id),
    loadPostFormData(db),
  ]);

  if (!post) notFound();
  const commentTree = buildCommentTree(comments);

  return (
    <>
      <PostForm post={{ ...post, tagIds: postTags.map((t) => t.id) }} {...formData} />
      {commentTree.length > 0 && (
        <LayerCard className="mt-8">
          <LayerCard.Header>
            <LayerCard.Title>评论 ({comments.length})</LayerCard.Title>
          </LayerCard.Header>
          <LayerCard.Body>
            <Comments comments={commentTree} postId={id} isAdmin />
          </LayerCard.Body>
        </LayerCard>
      )}
    </>
  );
}
