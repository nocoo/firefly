import { describe, expect, it } from "bun:test";
import { detectBot, parseDevice } from "./analytics";

describe("detectBot", () => {
  it.each([
    ["Googlebot/2.1", true, "Googlebot", "search"],
    ["bingbot/2.0", true, "Bingbot", "search"],
    ["Sogou web spider/4.0", true, "Sogou", "search"],
    ["YisouSpider", true, "YisouSpider", "search"],
    ["Mozilla/5.0 GPTBot/1.0", true, "GPTBot", "ai"],
    ["ClaudeBot/1.0", true, "ClaudeBot", "ai"],
    ["CCBot/2.0", true, "CCBot", "ai"],
    ["facebookexternalhit/1.1", true, "Facebook", "social"],
    ["Twitterbot/1.0", true, "Twitterbot", "social"],
    ["Uptime-Kuma/2.3.2", true, "Uptime Kuma", "monitor"],
    ["UptimeRobot/2.0", true, "UptimeRobot", "monitor"],
    ["SomeRandomBot/1.0", true, "Unknown Bot", "other"],
    ["Mozilla/5.0 Chrome/120.0", false, null, null],
    [null, false, null, null],
  ] as const)("detectBot(%j)", (ua, isBot, botName, botCategory) => {
    expect(detectBot(ua)).toEqual({ isBot, botName, botCategory });
  });
});

describe("parseDevice", () => {
  it.each([
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0 Safari/537.36",
      { deviceType: "desktop", browser: "Chrome", os: "macOS" },
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Version/17.0 Mobile/15E148 Safari/604.1",
      { deviceType: "mobile", browser: "Safari", os: "iOS" },
    ],
    [
      "Mozilla/5.0 (iPad; CPU OS 17_0) Version/17.0 Mobile/15E148 Safari/604.1",
      { deviceType: "tablet", browser: "Safari", os: "iOS" },
    ],
    [
      "Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36",
      { deviceType: "mobile", browser: "Chrome", os: "Android" },
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/121.0",
      { deviceType: "desktop", browser: "Firefox", os: "Windows" },
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36 Edg/120.0",
      { deviceType: "desktop", browser: "Edge", os: "Windows" },
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36 OPR/106.0",
      { deviceType: "desktop", browser: "Opera", os: "Windows" },
    ],
    [
      "Opera/9.80 (Windows NT 6.1) Version/12.18",
      { deviceType: "desktop", browser: "Opera", os: "Windows" },
    ],
    ["Mozilla/5.0 (X11; Linux x86_64)", { deviceType: "desktop", browser: null, os: "Linux" }],
    ["CustomClient/1.0", { deviceType: "desktop", browser: null, os: null }],
    ["Googlebot/2.1", { deviceType: "bot", browser: null, os: null }],
    [null, { deviceType: "desktop", browser: null, os: null }],
  ])("parseDevice(%j)", (ua, expected) => {
    expect(parseDevice(ua)).toEqual(expected as never);
  });
});
