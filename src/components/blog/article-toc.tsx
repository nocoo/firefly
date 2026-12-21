"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TocEntry } from "@/models/markdown";

export function ArticleToc({ entries }: { entries: TocEntry[] }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [pip, setPip] = useState({ y: 0, ready: false });

  useEffect(() => {
    if (entries.length < 3) return;
    const headings = entries
      .map((e) => document.getElementById(e.id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    const topbar = document.querySelector(".blog-topbar");
    let frame = 0;
    const update = () => {
      frame = 0;
      const boundary = (topbar?.getBoundingClientRect().bottom ?? 0) + 48;
      let current = headings[0].id;
      for (const h of headings) {
        if (h.getBoundingClientRect().top > boundary) break;
        current = h.id;
      }
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll > 80 && maxScroll - window.scrollY <= 32)
        current = headings[headings.length - 1].id;
      setActiveId(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const ro = new ResizeObserver(schedule);
    const article = headings[0].closest("article");
    if (article) ro.observe(article);
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [entries]);

  useLayoutEffect(() => {
    const item = activeId ? listRef.current?.querySelector("li[data-active]") : null;
    if (item instanceof HTMLElement)
      setPip({ y: item.offsetTop + item.offsetHeight / 2 - 2.5, ready: true });
  }, [activeId]);

  if (entries.length < 3) return null;

  return (
    <nav className="article-toc" aria-label="目录">
      <p className="article-toc-heading">目录</p>
      <div className="article-toc-track">
        <span
          className="article-toc-pip"
          aria-hidden="true"
          data-ready={pip.ready || undefined}
          style={{ transform: `translateY(${pip.y}px)` }}
        />
        <ul ref={listRef} className="article-toc-list">
          {entries.map((e) => (
            <li key={e.id} data-depth={e.depth} data-active={e.id === activeId || undefined}>
              <a href={`#${e.id}`} aria-current={e.id === activeId ? "location" : undefined}>
                {e.text}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
