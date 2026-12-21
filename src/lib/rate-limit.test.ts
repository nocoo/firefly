import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { _testHelpers, rateLimit } from "./rate-limit";

describe("rateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    _testHelpers.reset();
  });

  afterEach(() => vi.useRealTimers());

  it("enforces limit, tracks remaining, and does not consume quota when blocked", () => {
    expect(rateLimit("ip", 3, 1000)).toMatchObject({ allowed: true, remaining: 2 });
    expect(rateLimit("ip", 3, 1000)).toMatchObject({ allowed: true, remaining: 1 });
    expect(rateLimit("ip", 3, 1000)).toMatchObject({ allowed: true, remaining: 0 });
    expect(rateLimit("ip", 3, 1000)).toMatchObject({ allowed: false, remaining: 0 });
    expect(rateLimit("ip", 3, 1000)).toMatchObject({ allowed: false, remaining: 0 });

    vi.advanceTimersByTime(1001);
    expect(rateLimit("ip", 3, 1000)).toMatchObject({ allowed: true, remaining: 2 });
  });

  it("isolates buckets per key and supports limit = 0", () => {
    expect(rateLimit("a", 1, 1000).allowed).toBe(true);
    expect(rateLimit("b", 1, 1000).allowed).toBe(true);
    expect(rateLimit("a", 1, 1000).allowed).toBe(false);
    expect(rateLimit("b", 1, 1000).allowed).toBe(false);
    expect(rateLimit("zero", 0, 1000)).toMatchObject({ allowed: false, remaining: 0 });
  });

  it("slides the window and computes accurate non-negative resetMs", () => {
    rateLimit("ip", 2, 1000);
    vi.advanceTimersByTime(300);
    rateLimit("ip", 2, 1000);
    expect(rateLimit("ip", 2, 1000)).toEqual({ allowed: false, remaining: 0, resetMs: 700 });

    vi.advanceTimersByTime(701);
    const next = rateLimit("ip", 2, 1000);
    expect(next.allowed).toBe(true);
    expect(next.resetMs).toBeGreaterThanOrEqual(0);
  });

  it("sweeps fully expired buckets while retaining partially active ones", () => {
    rateLimit("survivor", 5, 90_000);
    vi.advanceTimersByTime(50_000);
    rateLimit("survivor", 5, 90_000);
    expect(_testHelpers.size()).toBe(1);

    vi.advanceTimersByTime(61_000);
    rateLimit("other", 5, 90_000);
    expect(_testHelpers.size()).toBe(2);

    _testHelpers.reset();
    rateLimit("temp", 5, 1000);
    vi.advanceTimersByTime(61_000);
    rateLimit("other", 5, 1000);
    expect(_testHelpers.size()).toBe(1);
  });
});
