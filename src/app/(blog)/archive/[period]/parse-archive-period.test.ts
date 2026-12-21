import { describe, it, expect } from "bun:test";
import { parseArchivePeriod } from "./parse-archive-period";

describe("parseArchivePeriod", () => {
  it.each([
    ["2026", { year: 2026 }],
    ["1970", { year: 1970 }],
    ["2026-02", { year: 2026, month: 2 }],
    ["2024-01", { year: 2024, month: 1 }],
    ["2024-12", { year: 2024, month: 12 }],
  ])("parses valid period %s", (input, expected) => {
    expect(parseArchivePeriod(input)).toEqual(expected);
  });

  it.each(["2026-00", "2026-13", "2026-99", "2026-foo", "abc", "", "1969", "2026-02-15"])(
    "rejects invalid period %s",
    (input) => {
      expect(parseArchivePeriod(input)).toBeNull();
    },
  );
});
