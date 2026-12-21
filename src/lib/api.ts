import { type NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";
import type { ZodType } from "zod";

export function jsonResponse<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function errorResponse(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export function notFoundResponse(resource = "Resource"): NextResponse {
  return errorResponse(`${resource} not found`, 404);
}

export interface ApiContext<Params = unknown> {
  params: Promise<Params>;
  session: Session | null;
}

export interface ApiOptions {
  auth?: "session";
  onError?: (error: unknown) => Response | null | undefined;
  logLabel?: string;
  fallbackMessage?: string;
}

const BAD_REQUEST_ERRORS = new Set([
  "BodyFieldTypeError",
  "PostAttributionError",
  "PostFieldValidationError",
]);

export type ApiHandler<Params = Record<string, never>> = ((
  req?: NextRequest,
  routeCtx?: { params: Promise<Params> },
) => Promise<Response>) &
  ((req: NextRequest, routeCtx: { params: Promise<Params> }) => Promise<Response>);

export function withApi<Params = Record<string, never>>(
  handler: (req: NextRequest, ctx: ApiContext<Params>) => Promise<Response> | Response,
  options?: ApiOptions,
): ApiHandler<Params> {
  return async (req, routeCtx) => {
    let session: Session | null = null;
    if (options?.auth === "session") {
      const { auth } = await import("@/lib/auth");
      session = await auth();
      if (!session?.user) return errorResponse("Unauthorized", 401);
    }
    try {
      return await handler(req as NextRequest, {
        params: routeCtx?.params ?? (Promise.resolve({}) as Promise<Params>),
        session,
      });
    } catch (error) {
      const handled = options?.onError?.(error);
      if (handled) return handled;
      if (error instanceof Error) {
        if (error.name === "DbError") {
          return errorResponse(error.message, (error as Error & { status?: number }).status ?? 500);
        }
        if (BAD_REQUEST_ERRORS.has(error.name)) {
          return errorResponse(error.message, 400);
        }
      }
      if (options?.logLabel) console.error(`${options.logLabel}:`, error);
      const message =
        options?.fallbackMessage ??
        (error instanceof Error ? error.message : "Internal server error");
      return errorResponse(message, 500);
    }
  };
}

export async function parseJsonBody<T = Record<string, unknown>>(
  req: Pick<Request, "json">,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }>;
export async function parseJsonBody<T>(
  req: Pick<Request, "json">,
  schema: ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }>;
export async function parseJsonBody<T = Record<string, unknown>>(
  req: Pick<Request, "json">,
  schema?: ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: errorResponse("Invalid JSON body") };
  }
  if (!schema) return { ok: true, data: raw as T };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, response: errorResponse(parsed.error.issues[0].message) };
  }
  return { ok: true, data: parsed.data };
}
