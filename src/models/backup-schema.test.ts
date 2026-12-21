import { describe, expect, it } from "bun:test";
import { BACKUP_SCHEMA_VERSION, epochToIso, nullableEpochToIso } from "./backup-schema";

describe("backup-schema", () => {
  it("exports schema version 2", () => {
    expect(BACKUP_SCHEMA_VERSION).toBe(2);
  });

  it.each([
    [0, "1970-01-01T00:00:00.000Z"],
    [1704112245, "2024-01-01T12:30:45.000Z"],
    [1774483200, "2026-03-26T00:00:00.000Z"],
  ])("epochToIso(%i) -> %s", (epoch, iso) => {
    expect(epochToIso(epoch)).toBe(iso);
    expect(nullableEpochToIso(epoch)).toBe(iso);
  });

  it("nullableEpochToIso returns null for null", () => {
    expect(nullableEpochToIso(null)).toBeNull();
  });
});
