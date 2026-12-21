import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { PostForm } from "@/components/admin/post-form";
import { loadPostFormData } from "../_shared";

export const metadata: Metadata = { title: "新建文章" };

export default async function NewPostPage() {
  return <PostForm {...await loadPostFormData(getDb())} />;
}
