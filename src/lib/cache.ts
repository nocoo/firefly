export function createCache<T>(ttl: number) {
  let entry: { value: T; cachedAt: number } | null = null;

  return {
    get(): T | null {
      return entry && Date.now() - entry.cachedAt < ttl ? entry.value : null;
    },
    set(value: T): void {
      entry = { value, cachedAt: Date.now() };
    },
    invalidate(): void {
      entry = null;
    },
  };
}
