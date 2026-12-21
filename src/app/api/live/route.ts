import { APP_VERSION } from "@/lib/version";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  let database: { connected: boolean; error?: string };
  try {
    await getDb().query("SELECT 1 AS probe");
    database = { connected: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    database = { connected: false, error: msg.replace(/\bok\b/gi, "***") };
  }

  return Response.json(
    {
      status: database.connected ? "ok" : "error",
      version: APP_VERSION,
      component: "firefly",
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
      database,
    },
    { status: database.connected ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
