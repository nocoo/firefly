import { beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createMockDb } from "@/data/core/test-utils";
import { _testHelpers, getAiSettings, maskApiKey, updateAiSettings } from "./ai-settings";

const { parseRow, DEFAULTS } = _testHelpers;

const sampleRow = {
  ai_provider: "anthropic",
  ai_api_key: "sk-ant-test1234",
  ai_model: "claude",
  ai_base_url: "",
  ai_sdk_type: "",
  ai_auth_type: "",
};

describe("ai-settings", () => {
  let db: Db;
  beforeEach(() => {
    db = createMockDb();
  });

  it("parseRow parses valid rows, bearer/apiKey authType, and coerces invalid values", () => {
    expect(parseRow(sampleRow)).toEqual({
      provider: "anthropic",
      apiKey: "sk-ant-test1234",
      model: "claude",
      baseURL: "",
      sdkType: "",
      authType: "",
    });
    expect(parseRow({ ...sampleRow, ai_auth_type: "bearer" }).authType).toBe("bearer");
    expect(parseRow({ ...sampleRow, ai_auth_type: "apiKey" }).authType).toBe("apiKey");
    expect(parseRow({ ...sampleRow, ai_auth_type: "weird" }).authType).toBe("");
    expect(
      parseRow({
        ai_provider: "",
        ai_api_key: "",
        ai_model: "",
        ai_base_url: "",
        ai_sdk_type: "",
        ai_auth_type: "",
      }),
    ).toEqual(DEFAULTS);
  });

  it.each([
    ["sk-ant-test1234", "***********1234"],
    ["", ""],
    ["abcd", "abcd"],
    ["abc", "abc"],
  ])("maskApiKey(%j) -> %j", (key, expected) => {
    expect(maskApiKey(key)).toBe(expected);
  });

  it("gets and updates AI settings (short-circuiting on empty input)", async () => {
    vi.mocked(db.firstOrNull).mockResolvedValueOnce(sampleRow).mockResolvedValueOnce(null);
    expect((await getAiSettings(db)).provider).toBe("anthropic");
    expect(await getAiSettings(db)).toEqual(DEFAULTS);

    vi.mocked(db.firstOrNull).mockResolvedValue({ ...sampleRow, ai_provider: "glm" });
    await updateAiSettings(db, {});
    expect(db.execute).not.toHaveBeenCalled();

    vi.mocked(db.execute).mockResolvedValue({ changes: 1, duration: 0 });
    const res = await updateAiSettings(db, {
      provider: "glm",
      apiKey: "k",
      model: "m",
      baseURL: "https://ex.com",
      sdkType: "openai",
      authType: "bearer",
    });
    expect(res.provider).toBe("glm");
    expect(vi.mocked(db.execute).mock.calls[0][0]).toContain("updated_at = unixepoch()");
  });
});
