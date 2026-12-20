export async function register(): Promise<void> {
  // Dynamically import Node-only APIs inside the runtime guard so Turbopack's
  // Edge Runtime build of instrumentation.ts does not bundle process.memoryUsage.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { COLLECTION_INTERVAL_MS, startMemoryCollection } = await import("./lib/memory-monitor");
    console.log(
      `[instrumentation] Starting memory collection (interval: ${COLLECTION_INTERVAL_MS / 1000}s)...`,
    );
    startMemoryCollection(COLLECTION_INTERVAL_MS);
  }
}
