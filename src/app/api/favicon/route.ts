import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSiteSettings } from "@/data/settings";
import { getLogoUrl, type LogoSize } from "@/lib/r2-assets";

const VALID_SIZES: LogoSize[] = [16, 32, 48, 180, 192, 512];

export async function GET(request: NextRequest) {
  const parsed = parseInt(request.nextUrl.searchParams.get("size") ?? "", 10);
  const size: LogoSize = VALID_SIZES.includes(parsed as LogoSize) ? (parsed as LogoSize) : 32;
  const { siteLogoVersion } = await getSiteSettings(getDb());

  return NextResponse.redirect(
    siteLogoVersion
      ? getLogoUrl(siteLogoVersion, size)
      : new URL("/favicon.ico", request.nextUrl.origin),
    302,
  );
}
