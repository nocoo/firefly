import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

const persistDir = process.env.CF_PERSIST_DIR;

export default defineConfig({
  plugins: [
    cloudflare({
      persistState: persistDir ? { path: persistDir } : true,
    }),
  ],
});
