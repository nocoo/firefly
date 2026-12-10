import { bindings, defineConfig } from "cf/config";

export default defineConfig((ctx) => {
  if (ctx.mode === "test") {
    return {
      worker: {
        name: "firefly-e2e-local",
        compatibilityDate: "2026-03-01",
        entrypoint: "src/index.ts",
        env: {
          DB: bindings.d1({
            name: "firefly-e2e-local",
            id: "00000000-0000-0000-0000-000000000000",
          }),
          WORKER_SECRET: bindings.text("test-secret"),
        },
      },
    };
  }

  if (ctx.mode === "dev") {
    return {
      worker: {
        name: "firefly",
        compatibilityDate: "2026-03-01",
        entrypoint: "src/index.ts",
        env: {
          DB: bindings.d1({
            name: "lizhengme-db",
            id: "4bf7da18-b41c-41c1-8191-20e664c2f067",
          }),
          WORKER_SECRET: bindings.text("test-secret"),
        },
      },
    };
  }

  return {
    worker: {
      name: "firefly",
      compatibilityDate: "2026-03-01",
      entrypoint: "src/index.ts",
      workersDev: false,
      previewUrls: false,
      domains: ["firefly.worker.hexly.ai"],
      env: {
        DB: bindings.d1({
          name: "lizhengme-db",
          id: "4bf7da18-b41c-41c1-8191-20e664c2f067",
        }),
        WORKER_SECRET: bindings.secret(),
      },
    },
  };
});
