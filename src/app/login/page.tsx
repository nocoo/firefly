import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LoginCard } from "@/components/auth/login-card";
import { getDb } from "@/lib/db";
import { getSiteSettings } from "@/data/settings";
import { getLogoUrl } from "@/lib/r2-assets";
import { resolveCallbackUrl } from "@/lib/safe-callback";

export const metadata: Metadata = {
  title: "Sign In",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const callbackUrl = resolveCallbackUrl((await searchParams).callbackUrl);
  if (await auth()) redirect(callbackUrl);

  const settings = await getSiteSettings(getDb());
  return (
    <LoginCard
      logoUrl={settings.siteLogoVersion ? getLogoUrl(settings.siteLogoVersion, 80) : null}
    />
  );
}
