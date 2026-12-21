export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:17028";

export type ApiRes = { res: Response; data: any };

async function req(
  method: string,
  path: string,
  body?: unknown,
  init?: RequestInit,
): Promise<ApiRes> {
  const isRaw =
    body === undefined ||
    typeof body === "string" ||
    body instanceof FormData ||
    body instanceof URLSearchParams;
  const headers: Record<string, string> =
    body !== undefined && !isRaw ? { "Content-Type": "application/json" } : {};
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    method,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
    ...(body !== undefined ? { body: isRaw ? (body as BodyInit) : JSON.stringify(body) } : {}),
  });
  const isJson = res.headers.get("content-type")?.includes("application/json");
  return { res, data: isJson ? await res.json().catch(() => null) : null };
}

export const api = {
  get: (path: string, init?: RequestInit) => req("GET", path, undefined, init),
  head: (path: string, init?: RequestInit) => req("HEAD", path, undefined, init),
  post: (path: string, body?: unknown, init?: RequestInit) => req("POST", path, body, init),
  put: (path: string, body?: unknown, init?: RequestInit) => req("PUT", path, body, init),
  patch: (path: string, body?: unknown, init?: RequestInit) => req("PATCH", path, body, init),
  del: (path: string, init?: RequestInit) => req("DELETE", path, undefined, init),
};

export const uid = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

export function minimalPng(): Uint8Array<ArrayBuffer> {
  return new Uint8Array(
    Buffer.from(
      "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c626060000000040001a035d9180000000049454e44ae426082",
      "hex",
    ),
  );
}

export async function withPost<T>(
  overrides: Record<string, unknown>,
  fn: (post: any, slug: string) => Promise<T>,
): Promise<T> {
  const slug = (overrides.slug as string | undefined) ?? uid("e2e-post");
  const { res, data } = await api.post("/api/posts", {
    title: "E2E Test Post",
    slug,
    content: "E2E test content.",
    status: "draft",
    ...overrides,
  });
  if (res.status !== 201) throw new Error(`withPost failed: ${res.status} ${JSON.stringify(data)}`);
  try {
    return await fn(data, slug);
  } finally {
    await api.del(`/api/posts/${slug}`).catch(() => {});
  }
}
