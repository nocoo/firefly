import { CommentForm, DeleteCommentButton } from "@/components/blog/comment-actions";
import { formatDateDisplay } from "@/lib/seo";
import type { CommentTree } from "@/models/types";

function CommentItem({
  comment,
  depth = 0,
  isAdmin,
}: {
  comment: CommentTree;
  depth?: number;
  isAdmin?: boolean;
}) {
  const anchorId = `c-${comment.id}`;
  return (
    <div
      id={anchorId}
      className={Math.min(depth, 3) > 0 ? "ml-6 border-l-2 border-blog-separator pl-4" : ""}
    >
      <div className="scroll-mt-12 py-4">
        <div className="mb-2 flex items-center gap-2 text-sm text-blog-text">
          <span className="font-medium text-blog-text">
            {comment.author_url ? (
              <a
                href={comment.author_url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="transition-colors hover:text-blog-accent"
              >
                {comment.author_name}
              </a>
            ) : (
              comment.author_name
            )}
          </span>
          <span>&middot;</span>
          <a
            href={`#${anchorId}`}
            className="text-blog-muted transition-colors hover:text-blog-accent"
            aria-label="评论链接"
          >
            <time dateTime={new Date(comment.created_at * 1000).toISOString()}>
              {formatDateDisplay(comment.created_at)}
            </time>
          </a>
          {isAdmin && (
            <DeleteCommentButton commentId={comment.id} authorName={comment.author_name} />
          )}
        </div>
        <div className="text-sm leading-relaxed text-blog-text">{comment.content}</div>
      </div>
      {comment.children.length > 0 && (
        <div>
          {comment.children.map((child) => (
            <CommentItem
              key={child.id}
              comment={child}
              depth={depth + 1}
              {...(isAdmin ? { isAdmin } : {})}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function Comments({
  comments,
  postId,
  isAdmin,
}: {
  comments: CommentTree[];
  postId: string;
  isAdmin?: boolean;
}) {
  return (
    <section className="mt-12 border-t border-blog-separator pt-6">
      <h2 className="mb-4 text-lg font-semibold text-blog-text">评论</h2>
      {comments.length === 0 ? (
        <p className="text-sm text-blog-muted">暂无评论。</p>
      ) : (
        <div className="divide-y divide-blog-separator">
          {comments.map((comment) => (
            <CommentItem key={comment.id} comment={comment} {...(isAdmin ? { isAdmin } : {})} />
          ))}
        </div>
      )}
      <CommentForm postId={postId} enabled={Boolean(isAdmin)} />
    </section>
  );
}
