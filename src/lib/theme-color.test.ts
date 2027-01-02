import { describe, expect, it } from "bun:test";
import {
  syncThemeColorMeta,
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  themeColorFor,
} from "./theme-color";

describe("theme-color", () => {
  it.each([
    ["light", THEME_COLOR_LIGHT],
    ["system", THEME_COLOR_LIGHT],
    [undefined, THEME_COLOR_LIGHT],
    ["dark", THEME_COLOR_DARK],
  ])("themeColorFor(%j) -> %s", (theme, expected) => {
    expect(themeColorFor(theme)).toBe(expected);
  });

  it("creates meta when missing and updates all existing metas", () => {
    const appended: Record<string, string>[] = [];
    const emptyDoc = {
      querySelectorAll: () => [],
      createElement: () => {
        const attrs: Record<string, string> = {};
        return {
          setAttribute: (k: string, v: string) => {
            attrs[k] = v;
          },
          attrs,
        };
      },
      head: { appendChild: (el: { attrs: Record<string, string> }) => appended.push(el.attrs) },
    };
    syncThemeColorMeta(THEME_COLOR_LIGHT, emptyDoc as unknown as Document);
    expect(appended).toEqual([{ name: "theme-color", content: "#f2f2f2" }]);

    const metas = [{ content: "#aaa" }, { content: "#bbb" }].map((m) => ({
      ...m,
      setAttribute(k: string, v: string) {
        if (k === "content") this.content = v;
      },
    }));
    syncThemeColorMeta(THEME_COLOR_DARK, { querySelectorAll: () => metas } as unknown as Document);
    expect(metas.map((m) => m.content)).toEqual(["#131313", "#131313"]);
  });
});
