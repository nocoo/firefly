/** Hex of `--basalt-background` (L0) for Safari `theme-color`. */
export const THEME_COLOR_LIGHT = "#f2f2f2";
export const THEME_COLOR_DARK = "#131313";

export function themeColorFor(theme: string | undefined): string {
  return theme === "dark" ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
}

export function syncThemeColorMeta(color: string, doc: Document = document): void {
  const metas = doc.querySelectorAll('meta[name="theme-color"]');
  if (metas.length === 0) {
    const meta = doc.createElement("meta");
    meta.setAttribute("name", "theme-color");
    meta.setAttribute("content", color);
    doc.head.appendChild(meta);
    return;
  }
  for (const meta of metas) {
    meta.setAttribute("content", color);
  }
}
