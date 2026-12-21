export function isSafeCallbackPath(raw: unknown): raw is string {
  return (
    typeof raw === "string" &&
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !raw.startsWith("/\\")
  );
}

export function resolveCallbackUrl(raw: unknown, fallback = "/admin"): string {
  return isSafeCallbackPath(raw) ? raw : fallback;
}
