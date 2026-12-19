import { mock } from "bun:test";
import * as nextCacheStub from "./next-cache-stub";

process.env.R2_PUBLIC_URL ??= "https://assets.example.com";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => nextCacheStub);
