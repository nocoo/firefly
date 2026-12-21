import { availableParallelism } from "node:os";
import { defineConfig } from "@playwright/test";

// Cap workers at ceil(cores/2) clamped to [2, 10] to avoid saturating the local Next→Worker pipe.
const workers = Math.max(2, Math.min(10, Math.ceil(availableParallelism() / 2)));

export default defineConfig({
  testDir: "./bdd",
  timeout: 30_000,
  retries: 1,
  fullyParallel: true,
  workers,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:27028",
    headless: true,
    screenshot: "only-on-failure",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
