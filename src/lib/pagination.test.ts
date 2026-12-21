import { describe, expect, it } from "bun:test";
import { buildPageSlots } from "./pagination";

describe("buildPageSlots", () => {
  it.each([
    [1, 1, [1]],
    [3, 5, [1, 2, 3, 4, 5]],
    [4, 7, [1, 2, 3, 4, 5, 6, 7]],
    [1, 20, [1, 2, 3, 4, "...", 20]],
    [2, 20, [1, 2, 3, 4, "...", 20]],
    [3, 20, [1, 2, 3, 4, 5, "...", 20]],
    [6, 20, [1, "...", 4, 5, 6, 7, 8, "...", 20]],
    [18, 20, [1, "...", 16, 17, 18, 19, 20]],
    [19, 20, [1, "...", 17, 18, 19, 20]],
    [20, 20, [1, "...", 17, 18, 19, 20]],
    [4, 8, [1, 2, 3, 4, 5, 6, "...", 8]],
  ])("buildPageSlots(%d, %d)", (current, total, expected) => {
    expect(buildPageSlots(current, total)).toEqual(expected as never);
  });
});
