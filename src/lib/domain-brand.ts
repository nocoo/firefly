import type { LucideIcon } from "@nocoo/basalt/icons";
import { Github, Twitter, Youtube } from "@/components/icons/brand";

export interface DomainBrand {
  Icon: LucideIcon;
  color: string;
  label: string;
}

const BRAND_MAP: Record<string, DomainBrand> = {
  "github.com": { Icon: Github, color: "#24292f", label: "GitHub" },
  "x.com": { Icon: Twitter, color: "#000000", label: "X" },
  "twitter.com": { Icon: Twitter, color: "#1da1f2", label: "Twitter" },
  "youtube.com": { Icon: Youtube, color: "#ff0000", label: "YouTube" },
};

export function getDomainBrand(hostname: string): DomainBrand | undefined {
  return BRAND_MAP[hostname.replace(/^www\./, "")];
}

export function getDisplayDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
