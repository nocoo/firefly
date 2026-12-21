import { afterEach, expect, it, vi } from "bun:test";
import { documentKeepsake, keepsakeIds, randomKeepsake } from "./journal-keepsake";

const freshDoc = () => ({ documentElement: { dataset: {} } }) as Document;
afterEach(() => vi.restoreAllMocks());

it("randomKeepsake picks all 6 ids and documentKeepsake persists valid ids without redrawing", () => {
  const random = vi.spyOn(Math, "random");
  for (const [i, id] of keepsakeIds.entries()) {
    random.mockReturnValue((i + 0.5) / keepsakeIds.length);
    expect(randomKeepsake()).toBe(id);
  }
  expect(new Set(keepsakeIds).size).toBe(6);

  random.mockClear();
  const doc = freshDoc();
  expect(documentKeepsake(doc, "garmin")).toBe("garmin");
  expect(documentKeepsake(doc, "gameboy")).toBe("garmin");
  doc.documentElement.dataset.keepsake = "../../bad";
  expect(documentKeepsake(doc, "ipod")).toBe("ipod");
  expect(random).not.toHaveBeenCalled();
});
