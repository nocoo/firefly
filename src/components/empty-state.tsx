import Link from "next/link";
import type { LucideIcon } from "@nocoo/basalt/icons";

export interface EmptyStateAction {
  label: string;
  href: string;
}

export interface EmptyStateProps {
  icon: LucideIcon;
  message: string;
  action?: EmptyStateAction | undefined;
  secondaryAction?: EmptyStateAction | undefined;
  variant?: "blog" | "admin";
}

export function EmptyState({
  icon: Icon,
  message,
  action,
  secondaryAction,
  variant = "blog",
}: EmptyStateProps) {
  const isAdmin = variant === "admin";
  return (
    <div
      className={`flex flex-col items-center gap-3 py-16 ${
        isAdmin ? "text-basalt-muted-foreground" : "text-blog-muted"
      }`}
    >
      <Icon className="h-8 w-8 opacity-40" strokeWidth={1.5} />
      <p className="text-sm">{message}</p>
      {action && (
        <div className="flex flex-wrap items-center justify-center gap-3 font-mono text-sm">
          <Link
            href={action.href}
            className={
              isAdmin
                ? "text-basalt-primary hover:underline"
                : "text-blog-text underline decoration-blog-accent decoration-2 underline-offset-4 hover:decoration-blog-text"
            }
          >
            {action.label}
          </Link>
          {secondaryAction && (
            <>
              <span aria-hidden="true">·</span>
              <Link
                href={secondaryAction.href}
                className={
                  isAdmin
                    ? "text-basalt-muted-foreground hover:text-basalt-foreground"
                    : "text-blog-muted hover:text-blog-text"
                }
              >
                {secondaryAction.label}
              </Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
