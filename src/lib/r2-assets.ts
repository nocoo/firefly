import "server-only";
import { getR2KeyPrefix } from "./r2";
import { getR2PublicUrl } from "./r2-client";

export type AvatarSize = 32 | 64 | 128 | 256;
export const AVATAR_SIZES: AvatarSize[] = [32, 64, 128, 256];
export type HumanAvatarSize = 32 | 64 | 80 | 128 | 256;
export const HUMAN_AVATAR_SIZES: HumanAvatarSize[] = [32, 64, 80, 128, 256];
export type LogoSize = 16 | 32 | 48 | 80 | 180 | 192 | 512;
export const LOGO_SIZES: LogoSize[] = [16, 32, 48, 80, 180, 192, 512];

const key = (path: string) => `${getR2KeyPrefix()}${path}`;
const url = (path: string) => `${getR2PublicUrl()}/${key(path)}`;
const agent = (id: string, v: string, s: AvatarSize) => `agents/${id}/${v}/avatar-${s}.jpg`;
const human = (id: string, v: string, s: HumanAvatarSize) => `humans/${id}/${v}/avatar-${s}.jpg`;
const logo = (v: string, s: LogoSize) => `site/${v}/logo-${s}.png`;

export const getAgentAvatarR2Key = (id: string, v: string, s: AvatarSize) => key(agent(id, v, s));
export const getAgentAvatarUrl = (id: string, v: string | null, s: AvatarSize) =>
  v ? url(agent(id, v, s)) : null;
export const getHumanAvatarR2Key = (id: string, v: string, s: HumanAvatarSize) =>
  key(human(id, v, s));
export const getHumanAvatarUrl = (id: string, v: string | null, s: HumanAvatarSize) =>
  v ? url(human(id, v, s)) : null;
export const getLogoR2Key = (v: string, s: LogoSize) => key(logo(v, s));
export const getLogoUrl = (v: string, s: LogoSize) => url(logo(v, s));
