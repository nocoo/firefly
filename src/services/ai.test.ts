import { describe, expect, it, vi } from "bun:test";

vi.mock("ai", () => ({ generateText: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: vi.fn(() => ({})) }));
vi.mock("@/data/ai-settings", () => ({ getAiSettings: vi.fn() }));
vi.mock("@nocoo/next-ai/server", () => ({ createAiModel: vi.fn(() => "mock-model") }));

const { generateText } = await import("ai");
const { getAiSettings } = await import("@/data/ai-settings");
const { createAiModel } = await import("@nocoo/next-ai/server");
const { generateExcerpt, summarizeUnfurl, EXCERPT_PROMPT, UNFURL_PROMPT } = await import("./ai");

const mockedGenerateText = vi.mocked(generateText);
const mockedGetAiSettings = vi.mocked(getAiSettings);
const mockedCreateAiModel = vi.mocked(createAiModel);

const baseSettings = {
  provider: "anthropic" as const,
  apiKey: "sk-test-key",
  model: "claude-sonnet-4-20250514",
  baseURL: "",
  sdkType: "" as const,
  authType: "" as const,
};

const mockAiText = (text: string) =>
  mockedGenerateText.mockResolvedValue({ text } as Awaited<ReturnType<typeof generateText>>);

describe("generateExcerpt", () => {
  it("builds prompt without truncation, forwards optional config, and trims output", async () => {
    mockedGetAiSettings.mockResolvedValue({
      ...baseSettings,
      baseURL: "https://custom.example.com",
      sdkType: "anthropic" as unknown as "",
      authType: "bearer" as unknown as "",
    });
    mockAiText("  A concise summary.  ");

    const body = "x".repeat(5000);
    expect(await generateExcerpt("My Title", body)).toBe("A concise summary.");
    expect(mockedCreateAiModel).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "anthropic",
        apiKey: "sk-test-key",
        authType: "bearer",
      }),
    );
    const { prompt, maxOutputTokens } = mockedGenerateText.mock.calls.at(-1)![0] as {
      prompt: string;
      maxOutputTokens: number;
    };
    expect(maxOutputTokens).toBe(1024);
    expect(prompt).toContain(EXCERPT_PROMPT);
    expect(prompt).toContain("My Title");
    expect(prompt.split("正文：\n")[1].length).toBe(5000);
  });

  it("returns empty string when AI returns empty text", async () => {
    mockedGetAiSettings.mockResolvedValue(baseSettings);
    mockAiText("");
    expect(await generateExcerpt("T", "C")).toBe("");
  });

  it.each([{ provider: "" as const }, { apiKey: "" }])(
    "throws 'AI not configured' for %j",
    async (override) => {
      mockedGetAiSettings.mockResolvedValue({ ...baseSettings, ...override });
      await expect(generateExcerpt("T", "C")).rejects.toThrow("AI not configured");
    },
  );
});

describe("summarizeUnfurl", () => {
  it("parses JSON (including fenced output) and includes OG + body context", async () => {
    mockedGetAiSettings.mockResolvedValue({
      ...baseSettings,
      baseURL: "https://custom.example.com",
      sdkType: "openai" as unknown as "",
    });
    mockAiText('```json\n{"title":"Raven","description":"Copilot代理"}\n```');

    expect(await summarizeUnfurl("My Title", "My Desc", "Body")).toEqual({
      title: "Raven",
      description: "Copilot代理",
    });
    const prompt = (mockedGenerateText.mock.calls.at(-1)![0] as { prompt: string }).prompt;
    expect(prompt).toContain(UNFURL_PROMPT);
    expect(prompt).toContain("OG Title: My Title");
    expect(prompt).toContain("OG Description: My Desc");
    expect(prompt).toContain("Page Content:\nBody");
  });

  it("normalizes missing or non-string description to empty string", async () => {
    mockedGetAiSettings.mockResolvedValue(baseSettings);
    mockAiText('{"title":"Valid Title","description":null}');
    expect(await summarizeUnfurl("T", null, "B")).toEqual({
      title: "Valid Title",
      description: "",
    });
  });

  it.each([
    ["empty provider", { provider: "" as const }, "T", "D", "B"],
    ["empty apiKey", { apiKey: "" }, "T", "D", "B"],
    ["empty context", {}, null, null, ""],
  ] as const)("returns null for %s", async (_label, override, title, desc, body) => {
    mockedGetAiSettings.mockResolvedValue({ ...baseSettings, ...override });
    expect(await summarizeUnfurl(title, desc, body)).toBeNull();
  });

  it.each([
    "",
    "Just plain text without JSON",
    '{"title":"","description":"desc"}',
    '{"title":123,"description":"desc"}',
  ])("returns null for unusable response %j", async (text) => {
    mockedGetAiSettings.mockResolvedValue(baseSettings);
    mockAiText(text);
    expect(await summarizeUnfurl("T", null, "B")).toBeNull();
  });

  it("logs warning and returns null on network error", async () => {
    mockedGetAiSettings.mockResolvedValue(baseSettings);
    mockedGenerateText.mockRejectedValue(new Error("Network error"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await summarizeUnfurl("T", "D", "B")).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      "[summarizeUnfurl] AI enhancement failed:",
      expect.any(Error),
    );
    warn.mockRestore();
  });
});
