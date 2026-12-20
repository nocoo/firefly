export interface MemorySnapshot {
  timestamp: number;
  heapUsedMB: number;
  heapTotalMB: number;
  rssMB: number;
  externalMB: number;
  arrayBuffersMB: number;
}

const MAX_SAMPLES = 2880;
const memoryHistory: MemorySnapshot[] = [];

let collectionInterval: ReturnType<typeof setInterval> | null = null;
let collectionStarted = false;
let lastHighMemoryWarnTime = 0;

export const COLLECTION_INTERVAL_MS = process.env.NODE_ENV === "development" ? 10_000 : 60_000;

function collectMemorySnapshot(): MemorySnapshot {
  const usage = process.memoryUsage();
  return {
    timestamp: Date.now(),
    heapUsedMB: Math.round((usage.heapUsed / 1024 / 1024) * 100) / 100,
    heapTotalMB: Math.round((usage.heapTotal / 1024 / 1024) * 100) / 100,
    rssMB: Math.round((usage.rss / 1024 / 1024) * 100) / 100,
    externalMB: Math.round((usage.external / 1024 / 1024) * 100) / 100,
    arrayBuffersMB: Math.round(((usage.arrayBuffers ?? 0) / 1024 / 1024) * 100) / 100,
  };
}

export function startMemoryCollection(intervalMs = 60_000): void {
  if (collectionInterval || collectionStarted) return;
  collectionStarted = true;

  memoryHistory.push(collectMemorySnapshot());

  collectionInterval = setInterval(() => {
    const snapshot = collectMemorySnapshot();
    memoryHistory.push(snapshot);

    if (memoryHistory.length > MAX_SAMPLES) {
      memoryHistory.shift();
    }

    const HIGH_MEMORY_THRESHOLD_MB = 500;
    const HIGH_MEMORY_WARN_INTERVAL_MS = 5 * 60 * 1000;
    if (snapshot.heapUsedMB > HIGH_MEMORY_THRESHOLD_MB) {
      const now = Date.now();
      if (now - lastHighMemoryWarnTime > HIGH_MEMORY_WARN_INTERVAL_MS) {
        console.warn(
          `[memory] High heap usage: ${snapshot.heapUsedMB}MB / ${snapshot.heapTotalMB}MB`,
        );
        lastHighMemoryWarnTime = now;
      }
    }
  }, intervalMs);
}

function ensureCollectionStarted(): void {
  if (!collectionStarted && typeof process !== "undefined") {
    startMemoryCollection(COLLECTION_INTERVAL_MS);
  }
}

export function getCurrentMemory(): MemorySnapshot {
  return collectMemorySnapshot();
}

export function getMemoryHistory(): MemorySnapshot[] {
  return [...memoryHistory];
}

export function getMemoryStats(): {
  current: MemorySnapshot;
  history: MemorySnapshot[];
  peakHeapMB: number;
  avgHeapMB: number;
  collectionStarted: number | null;
} {
  ensureCollectionStarted();

  const current = collectMemorySnapshot();
  const history = getMemoryHistory();

  const peakHeapMB =
    history.length > 0 ? Math.max(...history.map((s) => s.heapUsedMB)) : current.heapUsedMB;

  const avgHeapMB =
    history.length > 0
      ? Math.round((history.reduce((sum, s) => sum + s.heapUsedMB, 0) / history.length) * 100) / 100
      : current.heapUsedMB;

  return {
    current,
    history,
    peakHeapMB,
    avgHeapMB,
    collectionStarted: history.length > 0 ? history[0].timestamp : null,
  };
}
