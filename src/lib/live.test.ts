import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { GET } from "@/app/api/live/route";
import * as dbModule from "@/lib/db";
import { handleLiveRequest, withDeadline } from "@/lib/live";

describe("/api/live", () => {
  const queryMock = vi.fn();

  beforeEach(() => {
    queryMock.mockReset();
    vi.spyOn(dbModule, "getDb").mockReturnValue({
      query: queryMock,
      firstOrNull: vi.fn(),
      execute: vi.fn(),
      batch: vi.fn(),
      call: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 200 with required headers and checks.db=ok without success logging", async () => {
    queryMock.mockResolvedValue({ results: [{ ok: 1 }], meta: { changes: 0, duration: 1 } });
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");

    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(data.checks).toEqual({ db: "ok" });
    expect(data.component).toBe("firefly");
    expect(data.database).toEqual({ connected: true });
    expect(typeof data.uptime).toBe("number");
    expect(Number.isNaN(new Date(data.timestamp).getTime())).toBe(false);
    expect(queryMock).toHaveBeenCalledWith("SELECT 1 AS ok");
    expect(logSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
  });

  it("returns 503 down without leaking raw DB error messages", async () => {
    queryMock.mockRejectedValue(new Error("secret worker token rejected"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await handleLiveRequest();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");

    const body = await res.text();
    expect(body).not.toContain("secret worker token");
    expect(JSON.parse(body)).toMatchObject({
      status: "down",
      checks: { db: "error" },
      database: { connected: false },
    });
    expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "secret worker token rejected");
  });

  it("returns 503 down when SELECT 1 AS ok returns unexpected row", async () => {
    queryMock.mockResolvedValue({ results: [{ ok: 0 }], meta: { changes: 0, duration: 1 } });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await handleLiveRequest();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ status: "down", checks: { db: "error" } });
    expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "unexpected_result");
  });

  it("returns 503 down when DB probe exceeds shared deadline", async () => {
    queryMock.mockImplementation(() => new Promise(() => {}));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await handleLiveRequest(20);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      status: "down",
      checks: { db: "error" },
      database: { connected: false },
    });
    expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "live_timeout");
  });

  it("handles non-Error rejection and elapsed deadline", async () => {
    queryMock.mockRejectedValue("plain-failure");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await handleLiveRequest();
    expect(res.status).toBe(503);
    expect(errSpy).toHaveBeenCalledWith("live_check_db_failed", "plain-failure");

    await expect(withDeadline(Promise.resolve("late"), Date.now() - 1)).rejects.toThrow(
      "live_timeout",
    );
  });
});
