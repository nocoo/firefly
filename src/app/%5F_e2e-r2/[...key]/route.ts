import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { isLocalE2EMode, resolveLocalR2Path } from "@/lib/e2e-local";

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
};

export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  if (!isLocalE2EMode()) return NextResponse.json({ error: "Not Found" }, { status: 404 });

  const key = (await params).key.join("/");
  let filePath: string;
  try {
    filePath = resolveLocalR2Path(key);
  } catch {
    return NextResponse.json({ error: "Bad Request" }, { status: 400 });
  }

  try {
    const data = await readFile(filePath);
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": MIME_MAP[extname(key).toLowerCase()] ?? "application/octet-stream",
      },
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }
    throw err;
  }
}
