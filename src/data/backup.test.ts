import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import {
  clearBackyConfig,
  clearBackyPullKey,
  getBackyConfig,
  getBackyPullKey,
  saveBackyConfig,
  saveBackyPullKey,
  verifyBackyPullKey,
} from "./backup";

describe("backup data layer", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 1 });
  });

  it.each([
    [
      "configured",
      { backy_webhook_url: "https://backy.dev/hook", backy_api_key: "k1" },
      { webhookUrl: "https://backy.dev/hook", apiKey: "k1" },
    ],
    ["empty url", { backy_webhook_url: "", backy_api_key: "" }, null],
    ["null row", null, null],
  ])("getBackyConfig (%s)", async (_label, row, expected) => {
    vi.mocked(db.firstOrNull).mockResolvedValue(row);
    expect(await getBackyConfig(db)).toEqual(expected);
  });

  it.each([
    ["set", { backy_pull_key: "k1" }, "k1"],
    ["empty", { backy_pull_key: "" }, null],
    ["null row", null, null],
  ])("getBackyPullKey (%s)", async (_label, row, expected) => {
    vi.mocked(db.firstOrNull).mockResolvedValue(row);
    expect(await getBackyPullKey(db)).toBe(expected);
  });

  it("saves and clears Backy config and pull key", async () => {
    await saveBackyConfig(db, { webhookUrl: "https://b.dev/h", apiKey: "k1" });
    expect(db.execute).toHaveBeenCalledWith(expect.stringContaining("backy_webhook_url = ?"), [
      "https://b.dev/h",
      "k1",
    ]);

    await clearBackyConfig(db);
    expect(db.execute).toHaveBeenLastCalledWith(expect.stringContaining("backy_webhook_url = ?"), [
      "",
      "",
    ]);

    await saveBackyPullKey(db, "pk");
    expect(db.execute).toHaveBeenLastCalledWith(expect.stringContaining("backy_pull_key = ?"), [
      "pk",
    ]);

    await clearBackyPullKey(db);
    expect(db.execute).toHaveBeenLastCalledWith(expect.stringContaining("backy_pull_key = ?"), [
      "",
    ]);
  });

  it.each([
    ["matches", "valid", { backy_pull_key: "valid" }, true],
    ["mismatch", "wrong", { backy_pull_key: "valid" }, false],
    ["empty stored", "any", { backy_pull_key: "" }, false],
    ["null row", "any", null, false],
    ["empty input", "", null, false],
  ])("verifyBackyPullKey (%s)", async (_label, key, row, expected) => {
    vi.mocked(db.firstOrNull).mockResolvedValue(row);
    expect(await verifyBackyPullKey(db, key)).toBe(expected);
    if (!key) expect(db.firstOrNull).not.toHaveBeenCalled();
  });
});
