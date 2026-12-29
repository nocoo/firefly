import { handleLiveRequest } from "@/lib/live";

export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return handleLiveRequest();
}
