import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { createCache } from "./cache";

describe("createCache", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("caches values within TTL, resets TTL on overwrite, expires, and invalidates", () => {
    const cache = createCache<string>(1000);
    expect(cache.get()).toBeNull();

    cache.set("first");
    vi.advanceTimersByTime(800);
    expect(cache.get()).toBe("first");

    cache.set("second");
    vi.advanceTimersByTime(800);
    expect(cache.get()).toBe("second");

    vi.advanceTimersByTime(201);
    expect(cache.get()).toBeNull();

    cache.set("temp");
    cache.invalidate();
    expect(cache.get()).toBeNull();
  });
});
