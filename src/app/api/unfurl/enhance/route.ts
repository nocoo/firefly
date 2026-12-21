import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { summarizeUnfurl } from "@/services/ai";

export const POST = withApi(async (request) => {
  const { title, description, bodyText } = (await request.json()) as {
    title?: string;
    description?: string;
    bodyText?: string;
  };
  if (!title && !description) return errorResponse("title or description is required");

  const result = await summarizeUnfurl(title ?? null, description ?? null, bodyText ?? "");
  return result
    ? jsonResponse(result)
    : errorResponse("AI enhancement failed — check AI settings", 502);
});
