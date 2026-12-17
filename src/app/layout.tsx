import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { THEME_COLOR_DARK, THEME_COLOR_LIGHT } from "@/lib/theme-color";
import { IBM_Plex_Sans, IBM_Plex_Mono, IBM_Plex_Serif } from "next/font/google";
import { SITE_URL, OG_LOCALE, HTML_LANG, twitterAccountMeta, rssAlternateTypes } from "@/lib/seo";
import { getDb } from "@/lib/db";
import { getSiteSettings } from "@/data/public-content";
import { loadSiteIdentity } from "@/lib/site-identity";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});
const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});
const ibmPlexSerif = IBM_Plex_Serif({
  subsets: ["latin"],
  weight: ["400", "600"],
  style: ["normal", "italic"],
  variable: "--font-ibm-plex-serif",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR_LIGHT },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR_DARK },
  ],
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const db = getDb();
  const { settings, identity } = await loadSiteIdentity(db);
  const fullTitle = settings.siteTagline
    ? `${settings.siteName} – ${settings.siteTagline}`
    : settings.siteName;

  // Prefer siteDescription; fall back to siteTagline; omit if both empty
  // so Next.js does not render an empty <meta name="description"> tag.
  const description = settings.siteDescription || settings.siteTagline || undefined;

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: fullTitle,
      template: `%s | ${settings.siteName}`,
    },
    description,
    authors: [{ name: identity.siteAuthor, url: SITE_URL }],
    creator: identity.siteAuthor,
    publisher: identity.siteAuthor,
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-snippet": -1,
        "max-image-preview": "large",
        "max-video-preview": -1,
      },
    },
    alternates: {
      canonical: SITE_URL,
      languages: { [HTML_LANG]: SITE_URL },
      types: rssAlternateTypes(settings.siteName),
    },
    openGraph: {
      type: "website",
      locale: OG_LOCALE,
      url: SITE_URL,
      siteName: settings.siteName,
      title: fullTitle,
      description,
    },
    twitter: {
      card: "summary",
      ...twitterAccountMeta(settings.twitterHandle),
      title: fullTitle,
      description,
    },
    icons: {
      icon: "/api/favicon",
      apple: "/api/favicon?size=180",
    },
    other: {
      "text-scale": "scale",
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const db = getDb();
  const settings = await getSiteSettings(db);

  return (
    <html
      lang={HTML_LANG}
      data-font-style={settings.fontStyle}
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} ${ibmPlexSerif.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
