import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getCategoryBySlug } from "@/data/public-content";
import { ListPageHeader } from "@/components/blog/list-page-header";
import { Folder } from "@/components/icons/basalt";
import {
  PostListView,
  buildPagedMeta,
  loadPagedPosts,
  pagedPath,
  pagedTitle,
  parseOptionalPageRest,
} from "../../../_list";

type Props = { params: Promise<{ slug: string; rest?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, rest } = await params;
  const page = parseOptionalPageRest(rest);
  if (!page) return { title: "Not Found" };
  const db = getDb();
  const category = await getCategoryBySlug(db, slug);
  if (!category) return { title: "Not Found" };

  return buildPagedMeta(db, {
    title: pagedTitle(category.name, page),
    description:
      page === 1
        ? (category.description ?? `${category.name}分类下的文章`)
        : category.description || category.name,
    path: pagedPath(`/category/${page === 1 ? category.slug : slug}`, page),
  });
}

export default async function CategoryPage({ params }: Props) {
  const { slug, rest } = await params;
  const page = parseOptionalPageRest(rest);
  if (!page) notFound();
  const db = getDb();
  const category = await getCategoryBySlug(db, slug);
  if (!category) notFound();
  const { settings, posts, total } = await loadPagedPosts(db, page, { categoryId: category.id });

  return (
    <PostListView
      posts={posts}
      total={total}
      page={page}
      postsPerPage={settings.postsPerPage}
      basePath={`/category/${slug}`}
      jsonLdName={pagedTitle(category.name, page)}
      header={
        <ListPageHeader
          title={category.name}
          description={
            <>
              {category.description && (
                <>
                  <span>{category.description}</span>
                  <br />
                </>
              )}
              <span>{`${category.post_count} 篇文章`}</span>
            </>
          }
        />
      }
      emptyIcon={Folder}
      emptyMessage="该分类下暂无文章。"
      emptyAction={{ label: "返回首页", href: "/" }}
    />
  );
}
