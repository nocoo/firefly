import Link from "next/link";
import { ChevronLeft, ChevronRight } from "@/components/icons/basalt";
import { buildPageSlots } from "@/lib/pagination";

const LINK_CLS =
  "inline-flex h-8 min-w-8 items-center justify-center px-2 font-mono text-sm transition-colors";
const ACTIVE_CLS =
  "text-blog-text font-semibold underline decoration-blog-accent decoration-2 underline-offset-4";
const INACTIVE_CLS = "text-blog-muted hover:text-blog-text";
const DISABLED_CLS = "text-blog-muted/40 pointer-events-none";

export function Pagination({
  currentPage,
  totalPages,
  basePath,
  searchParams,
}: {
  currentPage: number;
  totalPages: number;
  basePath: string;
  searchParams?: Record<string, string>;
}) {
  if (totalPages <= 1) return null;

  const href = (page: number) => {
    if (searchParams) {
      const params = new URLSearchParams(searchParams);
      if (page > 1) params.set("page", String(page));
      const qs = params.toString();
      return qs ? `${basePath}?${qs}` : basePath;
    }
    if (page <= 1) return basePath === "/" ? "/" : basePath;
    return `${basePath === "/" ? "" : basePath}/page/${page}`;
  };

  const navBtn = (enabled: boolean, page: number, label: string, Icon: typeof ChevronLeft) =>
    enabled ? (
      <Link
        href={href(page)}
        prefetch={false}
        className={`${LINK_CLS} ${INACTIVE_CLS}`}
        aria-label={label}
      >
        <Icon className="h-4 w-4" strokeWidth={1.5} />
      </Link>
    ) : (
      <span className={`${LINK_CLS} ${DISABLED_CLS}`} aria-hidden="true">
        <Icon className="h-4 w-4" strokeWidth={1.5} />
      </span>
    );

  return (
    <nav className="flex items-center justify-center gap-1 py-8" aria-label="分页">
      {navBtn(currentPage > 1, currentPage - 1, "上一页", ChevronLeft)}
      {buildPageSlots(currentPage, totalPages).map((slot, i) =>
        slot === "..." ? (
          <span key={`ellipsis-${i}`} className={`${LINK_CLS} ${DISABLED_CLS}`}>
            …
          </span>
        ) : slot === currentPage ? (
          <span key={slot} className={`${LINK_CLS} ${ACTIVE_CLS}`} aria-current="page">
            {slot}
          </span>
        ) : (
          <Link
            key={slot}
            href={href(slot)}
            prefetch={false}
            className={`${LINK_CLS} ${INACTIVE_CLS}`}
          >
            {slot}
          </Link>
        ),
      )}
      {navBtn(currentPage < totalPages, currentPage + 1, "下一页", ChevronRight)}
    </nav>
  );
}
