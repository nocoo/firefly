import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const runtime = "edge";

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams;
  const safeTitle = (sp.get("title") ?? "").slice(0, 200) || "Untitled";
  const subtitle = (sp.get("subtitle") ?? "").slice(0, 80);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "80px",
        background: "#f5f4f3",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      {subtitle ? (
        <div
          style={{
            fontSize: 28,
            color: "#5c574a",
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            fontWeight: 600,
          }}
        >
          {subtitle}
        </div>
      ) : (
        <div />
      )}
      <div
        style={{
          display: "flex",
          fontSize: 72,
          fontWeight: 700,
          lineHeight: 1.15,
          color: "#1a1a1a",
          letterSpacing: "-0.02em",
        }}
      >
        {safeTitle}
      </div>
      <div
        style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 24, color: "#5c574a" }}
      >
        <div style={{ width: 12, height: 12, borderRadius: 999, background: "#1d4ed8" }} />
        firefly
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      headers: { "cache-control": "public, max-age=31536000, immutable" },
    },
  );
}
