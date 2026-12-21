import { describe, expect, it } from "bun:test";
import {
  buildAuthorProfileBrief,
  profileLookupPath,
  profileLookupUrl,
} from "./author-profile-brief";
import { hashNormalizedEmail } from "./human-profile";

const hash = hashNormalizedEmail("li@example.com");

describe("author-profile-brief", () => {
  it("strips trailing slash in profileLookupUrl and renders public & private briefs", () => {
    expect(profileLookupUrl("https://lizheng.me/", hash)).toBe(
      `https://lizheng.me${profileLookupPath(hash)}`,
    );

    const pub = buildAuthorProfileBrief({
      name: "Li Zheng",
      email: "li@example.com",
      hash,
      profilePublic: true,
      siteUrl: "https://lizheng.me",
    });
    expect(pub).toContain(`GET https://lizheng.me/api/authors/profile?hash=${hash}`);
    expect(pub).toContain('{ "name": "Li Zheng", "avatar":');
    expect(pub).not.toMatch(/agent/i);

    const priv = buildAuthorProfileBrief({
      name: "Draft",
      email: null,
      hash: null,
      profilePublic: false,
      siteUrl: "https://lizheng.me/",
    });
    expect(priv).toContain("未填写，无法计算 hash");
    expect(priv).toContain("未公开时返回空结果");
    expect(priv).toContain("https://lizheng.me/api/authors/profile?hash=<64-char-hex>");
  });
});
