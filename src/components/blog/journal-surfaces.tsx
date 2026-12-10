import Link from "next/link";

const isDev = process.env.NODE_ENV === "development";

export const journalSurfaceUrls = {
  play: isDev ? "https://lizheng-me.dev.hexly.ai/zh/" : "https://lizheng.me/zh/",
  resume: isDev ? "https://lizheng-dev.dev.hexly.ai/zh/" : "https://lizheng.dev/zh/",
  portfolio: isDev ? "https://index.dev.hexly.ai/" : "https://hexly.ai/",
};

const SURFACES = [
  { id: "play", name: "主页", href: journalSurfaceUrls.play },
  { id: "blog", name: "博客", href: "/" },
  { id: "resume", name: "简历", href: journalSurfaceUrls.resume },
  { id: "portfolio", name: "作品集", href: journalSurfaceUrls.portfolio },
] as const;

export function JournalSurfaces({ inert, onSelect }: { inert?: boolean; onSelect?: () => void }) {
  return (
    <nav className="journal-surfaces" aria-label="访问面" inert={inert}>
      {SURFACES.map((surface) =>
        surface.id === "blog" ? (
          <Link
            key={surface.id}
            href={surface.href}
            prefetch={false}
            data-surface-link={surface.id}
            aria-current="true"
            lang="zh-CN"
            {...(onSelect ? { onClick: onSelect } : {})}
          >
            {surface.name}
          </Link>
        ) : (
          <a key={surface.id} href={surface.href} data-surface-link={surface.id} lang="zh-CN">
            {surface.name}
          </a>
        ),
      )}
    </nav>
  );
}
