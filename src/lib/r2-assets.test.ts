import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

vi.hoisted(() => vi.resetModules());
import * as r2 from "./r2-assets";

const CDN = "https://cdn.test";
const PFX = "uploads/firefly/";
const ok = (k: string, u: string | null, p: string) =>
  expect([k, u]).toEqual([`${PFX}${p}`, `${CDN}/${PFX}${p}`]);

describe("r2-assets", () => {
  beforeEach(() => {
    vi.stubEnv("R2_PUBLIC_URL", CDN);
    vi.stubEnv("R2_KEY_PREFIX", PFX);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("builds CDN URLs, null for missing versions, and R2 keys for avatars and logos", () => {
    expect(r2.AVATAR_SIZES).toEqual([32, 64, 128, 256]);
    expect(r2.HUMAN_AVATAR_SIZES).toEqual([32, 64, 80, 128, 256]);
    expect(r2.LOGO_SIZES).toEqual([16, 32, 48, 80, 180, 192, 512]);
    expect(r2.getAgentAvatarUrl("a1", null, 64)).toBeNull();
    expect(r2.getHumanAvatarUrl("h1", null, 80)).toBeNull();
    for (const s of r2.AVATAR_SIZES) {
      const k = r2.getAgentAvatarR2Key("a1", "v1", s);
      ok(k, r2.getAgentAvatarUrl("a1", "v1", s), `agents/a1/v1/avatar-${s}.jpg`);
    }
    for (const s of r2.HUMAN_AVATAR_SIZES) {
      const k = r2.getHumanAvatarR2Key("h1", "v1", s);
      ok(k, r2.getHumanAvatarUrl("h1", "v1", s), `humans/h1/v1/avatar-${s}.jpg`);
    }
    for (const s of r2.LOGO_SIZES)
      ok(r2.getLogoR2Key("v1", s), r2.getLogoUrl("v1", s), `site/v1/logo-${s}.png`);
  });
});
