import { describe, expect, it } from "bun:test";
import { api } from "./client";

describe("POST/GET /api/unfurl", () => {
  it.each([
    [{}, /url is required/i],
    [{ url: "  " }, /url is required/i],
    [{ url: "file:///etc/passwd" }, /not permitted/i],
    [{ url: "http://localhost:3000" }, /private network/i],
    [{ url: "http://192.168.1.1" }, /private network/i],
    [{ url: "http://127.0.0.1" }, /private network/i],
    [{ url: "not-a-valid-url" }, /invalid url/i],
  ])("returns 400 for %o", async (body, pattern) => {
    const { res, data } = await api.post("/api/unfurl", body);
    expect(res.status).toBe(400);
    expect(data.error).toMatch(pattern);
  });

  it("returns 200 with metadata for a valid URL (requires server outbound HTTP)", async () => {
    const { res, data } = await api.post("/api/unfurl", { url: "https://example.com" });
    if (res.status !== 200) {
      if (
        res.status === 502 &&
        /failed to fetch url|dns resolution failed/i.test(data?.error ?? "")
      ) {
        return;
      }
      expect.fail(`Expected 200 but got ${res.status}: ${JSON.stringify(data)}`);
    }
    expect(data).toMatchObject({
      url: "https://example.com",
      title: expect.any(String),
      bodyText: expect.any(String),
    });
    expect(data).toHaveProperty("description");
    expect(data.title.length).toBeGreaterThan(0);
    expect(data.image === null || typeof data.image === "string").toBe(true);
  }, 15_000);

  it("returns 405 for GET requests", async () => {
    expect((await api.get("/api/unfurl")).res.status).toBe(405);
  });
});
