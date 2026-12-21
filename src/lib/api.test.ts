import { describe, it, expect, vi, beforeEach } from "bun:test";
import { z } from "zod";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { DbError } from "@/lib/db";
import { BodyFieldTypeError } from "@/lib/api/body-fields";
import { jsonResponse, errorResponse, notFoundResponse, withApi, parseJsonBody } from "./api";

describe("response helpers", () => {
  it("builds JSON, error, and 404 responses with default and custom statuses", async () => {
    const ok = jsonResponse({ ok: true, count: 3 });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toMatch(/application\/json/);
    await expect(ok.json()).resolves.toEqual({ ok: true, count: 3 });

    const created = jsonResponse({ created: true }, 201);
    expect(created.status).toBe(201);
    await expect(created.json()).resolves.toEqual({ created: true });

    const bad = errorResponse("bad");
    expect(bad.status).toBe(400);
    await expect(bad.json()).resolves.toEqual({ error: "bad" });

    const unprocessable = errorResponse("nope", 422);
    expect(unprocessable.status).toBe(422);
    await expect(unprocessable.json()).resolves.toEqual({ error: "nope" });

    const def404 = notFoundResponse();
    expect(def404.status).toBe(404);
    await expect(def404.json()).resolves.toEqual({ error: "Resource not found" });

    const post404 = notFoundResponse("Post");
    expect(post404.status).toBe(404);
    await expect(post404.json()).resolves.toEqual({ error: "Post not found" });
  });
});

describe("withApi", () => {
  beforeEach(() => vi.clearAllMocks());

  it("handles public, authenticated, and unauthenticated sessions", async () => {
    const pub = await withApi(async (_req, { params, session }) =>
      jsonResponse({ params: await params, session }),
    )();
    await expect(pub.json()).resolves.toEqual({ params: {}, session: null });
    expect(auth).not.toHaveBeenCalled();

    const mockSession = { user: { email: "a@b.com" } };
    vi.mocked(auth).mockResolvedValue(mockSession as never);
    const authed = await withApi<{ id: string }>(
      async (_req, { params, session }) => jsonResponse({ id: (await params).id, session }),
      { auth: "session" },
    )({} as never, { params: Promise.resolve({ id: "42" }) });
    expect(authed.status).toBe(200);
    await expect(authed.json()).resolves.toEqual({ id: "42", session: mockSession });

    for (const s of [null, {}]) {
      vi.mocked(auth).mockResolvedValue(s as never);
      const fn = vi.fn();
      expect((await withApi(fn, { auth: "session" })()).status).toBe(401);
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it("maps custom onError, DbError, bad-request errors, and 500 fallbacks", async () => {
    expect(
      (
        await withApi(
          () => {
            throw new Error("boom");
          },
          { onError: () => errorResponse("handled", 418) },
        )()
      ).status,
    ).toBe(418);

    const fallthrough = await withApi(
      () => {
        throw new Error("boom");
      },
      { onError: () => null },
    )();
    expect(fallthrough.status).toBe(500);
    await expect(fallthrough.json()).resolves.toEqual({ error: "boom" });

    for (const [err, status, message] of [
      [new DbError("Conflict", 409), 409, "Conflict"],
      [new DbError("Down"), 500, "Down"],
      [new BodyFieldTypeError("humanId"), 400, "Expected string or null for humanId"],
      ["plain", 500, "Internal server error"],
    ] as const) {
      const res = await withApi(() => {
        throw err;
      })();
      expect(res.status).toBe(status);
      await expect(res.json()).resolves.toEqual({ error: message });
    }

    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const logged = await withApi(
      () => {
        throw new Error("secret");
      },
      { logLabel: "Test API", fallbackMessage: "Failed" },
    )();
    expect(logged.status).toBe(500);
    await expect(logged.json()).resolves.toEqual({ error: "Failed" });
    expect(spy).toHaveBeenCalledWith("Test API:", expect.any(Error));
    spy.mockRestore();
  });
});

describe("parseJsonBody", () => {
  it("parses raw JSON, rejects invalid JSON, and validates Zod schemas", async () => {
    expect(await parseJsonBody({ json: () => Promise.resolve({ a: 1 }) })).toEqual({
      ok: true,
      data: { a: 1 },
    });

    const invalid = await parseJsonBody({ json: () => Promise.reject(new Error("bad")) });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.response.status).toBe(400);

    const schema = z.object({ name: z.string().min(1, "name required") });
    expect(await parseJsonBody({ json: () => Promise.resolve({ name: "hi" }) }, schema)).toEqual({
      ok: true,
      data: { name: "hi" },
    });

    const fail = await parseJsonBody({ json: () => Promise.resolve({ name: "" }) }, schema);
    expect(fail.ok).toBe(false);
    if (!fail.ok) {
      expect(fail.response.status).toBe(400);
      await expect(fail.response.json()).resolves.toEqual({ error: "name required" });
    }
  });
});
