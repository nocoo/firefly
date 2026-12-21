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
    syncThemeColorMeta("#1348dc", emptyDoc as unknown as Document);
    expect(appended).toEqual([{ name: "theme-color", content: "#1348dc" }]);

    const metas = [{ content: "#aaa" }, { content: "#bbb" }].map((m) => ({
      ...m,
      setAttribute(k: string, v: string) {
        if (k === "content") this.content = v;
      },
    }));
    syncThemeColorMeta("#6f98f0", { querySelectorAll: () => metas } as unknown as Document);
    expect(metas.map((m) => m.content)).toEqual(["#6f98f0", "#6f98f0"]);
  });
});
