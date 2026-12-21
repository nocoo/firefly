import { normalize, resolve } from "node:path";

export function isLocalE2EMode(): boolean {
  return !!(
    process.env.E2E_R2_LOCAL_DIR &&
    process.env.E2E_SKIP_AUTH === "true" &&
    process.env.E2E_TEST_RUNNER === "true"
  );
}

export function resolveLocalR2Path(key: string): string {
  const localDir = process.env.E2E_R2_LOCAL_DIR;
  if (!localDir) throw new Error("E2E_R2_LOCAL_DIR is not set");

  if (key.includes("..") || key.startsWith("/") || key.includes("\\")) {
    throw new Error(`Invalid R2 key: path traversal or absolute path rejected: ${key}`);
  }

  const root = resolve(localDir);
  const target = resolve(root, normalize(key));
  if (!target.startsWith(`${root}/`) && target !== root) {
    throw new Error(`Invalid R2 key: resolved path escapes local R2 root: ${key}`);
  }

  return target;
}
