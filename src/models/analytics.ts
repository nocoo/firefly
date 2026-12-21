import type { BotCategory, DeviceType } from "./types";

export interface BotInfo {
  isBot: boolean;
  botName: string | null;
  botCategory: BotCategory | null;
}

export interface DeviceInfo {
  deviceType: DeviceType;
  browser: string | null;
  os: string | null;
}

const BOT_PATTERNS: [RegExp, string, BotCategory][] = [
  [/googlebot/i, "Googlebot", "search"],
  [/bingbot/i, "Bingbot", "search"],
  [/yandexbot/i, "YandexBot", "search"],
  [/baiduspider/i, "Baiduspider", "search"],
  [/duckduckbot/i, "DuckDuckBot", "search"],
  [/sogou/i, "Sogou", "search"],
  [/yisou/i, "YisouSpider", "search"],
  [/slurp/i, "Yahoo! Slurp", "search"],
  [/gptbot/i, "GPTBot", "ai"],
  [/chatgpt-user/i, "ChatGPT-User", "ai"],
  [/claude-web|claudebot/i, "ClaudeBot", "ai"],
  [/anthropic-ai/i, "Anthropic", "ai"],
  [/cohere-ai/i, "Cohere", "ai"],
  [/perplexitybot/i, "PerplexityBot", "ai"],
  [/bytespider/i, "Bytespider", "ai"],
  [/ccbot/i, "CCBot", "ai"],
  [/google-extended/i, "Google-Extended", "ai"],
  [/facebookexternalhit/i, "Facebook", "social"],
  [/twitterbot/i, "Twitterbot", "social"],
  [/linkedinbot/i, "LinkedInBot", "social"],
  [/slackbot/i, "Slackbot", "social"],
  [/telegrambot/i, "TelegramBot", "social"],
  [/whatsapp/i, "WhatsApp", "social"],
  [/discordbot/i, "DiscordBot", "social"],
  [/uptime-kuma\//i, "Uptime Kuma", "monitor"],
  [/uptimerobot/i, "UptimeRobot", "monitor"],
  [/pingdom/i, "Pingdom", "monitor"],
  [/statuscake/i, "StatusCake", "monitor"],
  [/site24x7/i, "Site24x7", "monitor"],
  [/bot\b/i, "Unknown Bot", "other"],
  [/crawler/i, "Unknown Crawler", "other"],
  [/spider/i, "Unknown Spider", "other"],
  [/scraper/i, "Unknown Scraper", "other"],
  [/headless/i, "Headless Browser", "other"],
];

const BROWSER_PATTERNS: [RegExp, string][] = [
  [/edg\//i, "Edge"],
  [/opr\/|opera/i, "Opera"],
  [/chrome\//i, "Chrome"],
  [/safari\//i, "Safari"],
  [/firefox\//i, "Firefox"],
];

// Order matters: iOS/Android must precede macOS/Linux.
const OS_PATTERNS: [RegExp, string][] = [
  [/iphone|ipad|ipod/i, "iOS"],
  [/android/i, "Android"],
  [/windows/i, "Windows"],
  [/macintosh|mac os/i, "macOS"],
  [/linux/i, "Linux"],
];

function matchFirst(ua: string, patterns: [RegExp, string][]): string | null {
  for (const [pattern, name] of patterns) {
    if (pattern.test(ua)) return name;
  }
  return null;
}

export function detectBot(userAgent: string | null): BotInfo {
  if (userAgent) {
    for (const [pattern, botName, botCategory] of BOT_PATTERNS) {
      if (pattern.test(userAgent)) return { isBot: true, botName, botCategory };
    }
  }
  return { isBot: false, botName: null, botCategory: null };
}

export function parseDevice(userAgent: string | null): DeviceInfo {
  if (!userAgent) return { deviceType: "desktop", browser: null, os: null };
  if (detectBot(userAgent).isBot) return { deviceType: "bot", browser: null, os: null };

  const deviceType: DeviceType = /tablet|ipad/i.test(userAgent)
    ? "tablet"
    : /mobile|iphone|android.*mobile/i.test(userAgent)
      ? "mobile"
      : "desktop";

  return {
    deviceType,
    browser: matchFirst(userAgent, BROWSER_PATTERNS),
    os: matchFirst(userAgent, OS_PATTERNS),
  };
}
