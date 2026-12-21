import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import type { Db } from "@/lib/db";
import { createTaxonomySlugHandlers } from "./taxonomy-routes";

const mockDb = {} as Db;
vi.mock("@/lib/db", () => ({
  getDb: () => mockDb,
  DbError: class DbError extends Error {
    constructor(
      message: string,
      public readonly status?: number,
    ) {
      super(message);
      this.name = "DbError";
    }
  },
}));

import { DbError } from "@/lib/db";

const sample = { id: "id-1", slug: "tag-1", name: "Tag One" };
const params = () => ({ params: Promise.resolve({ slug: "tag-1" }) });
const req = (method: string, body?: unknown) =>
  new NextRequest("http://localhost/api/test/tag-1", {
    method,
    ...(body !== undefined
      ? {
          body: typeof body === "string" ? body : JSON.stringify(body),
          headers: { "Content-Type": "application/json" },
        }
      : {}),
  });

describe("createTaxonomySlugHandlers", () => {
  const getBySlug = vi.fn();
  const update = vi.fn();
  const del = vi.fn();
  const parseUpdateBody = vi.fn();
  const handlers = createTaxonomySlugHandlers<typeof sample, { name?: string }>({
    entityName: "Tag",
    getBySlug,
    update,
    delete: del,
    parseUpdateBody,
  });

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it("handles GET, PUT (with and without parser), DELETE, 404s, and bad JSON", async () => {
    getBySlug.mockResolvedValue(sample);
    expect(await (await handlers.GET(req("GET"), params())).json()).toEqual(sample);

    parseUpdateBody.mockReturnValue({ name: "Mapped" });
    update.mockResolvedValue({ ...sample, name: "Mapped" });
    expect((await handlers.PUT(req("PUT", { name: "Mapped" }), params())).status).toBe(200);
    expect(update).toHaveBeenCalledWith(mockDb, "id-1", { name: "Mapped" });

    const raw = createTaxonomySlugHandlers<typeof sample, { name?: string }>({
      entityName: "Tag",
      getBySlug,
      update,
      delete: del,
    });
    expect((await raw.PUT(req("PUT", { name: "Raw" }), params())).status).toBe(200);
    expect(update).toHaveBeenLastCalledWith(mockDb, "id-1", { name: "Raw" });

    del.mockResolvedValue(true);
    expect(await (await handlers.DELETE(req("DELETE"), params())).json()).toEqual({
      deleted: true,
    });

    expect((await handlers.PUT(req("PUT", "not json"), params())).status).toBe(400);
    update.mockResolvedValue(null);
    expect((await handlers.PUT(req("PUT", { name: "X" }), params())).status).toBe(404);
    del.mockResolvedValue(false);
    expect((await handlers.DELETE(req("DELETE"), params())).status).toBe(404);

    getBySlug.mockResolvedValue(null);
    for (const m of ["GET", "PUT", "DELETE"] as const) {
      expect((await handlers[m](req(m), params())).status).toBe(404);
    }
  });

  it.each([
    [new DbError("Conflict", 409), 409, "Conflict"],
    [new DbError("Down"), 500, "Down"],
    [new Error("boom"), 500, "Internal server error"],
  ])("maps %s consistently across GET/PUT/DELETE", async (err, status, msg) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getBySlug.mockRejectedValueOnce(err);
    const r = await handlers.GET(req("GET"), params());
    expect(r.status).toBe(status);
    expect((await r.json()).error).toBe(msg);

    getBySlug.mockResolvedValue(sample);
    parseUpdateBody.mockReturnValue({ name: "X" });
    update.mockRejectedValueOnce(err);
    expect((await handlers.PUT(req("PUT", { name: "X" }), params())).status).toBe(status);
    del.mockRejectedValueOnce(err);
    expect((await handlers.DELETE(req("DELETE"), params())).status).toBe(status);
  });
});
