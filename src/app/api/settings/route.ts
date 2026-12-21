import { z } from "zod";
import { getDb } from "@/lib/db";
import { jsonResponse, withApi, parseJsonBody } from "@/lib/api";
import { getSiteSettings, updateSiteSettings, type UpdateSiteSettingsInput } from "@/data/settings";
import { wechatSettingsSchema } from "@/models/wechat";

const settingsUpdateSchema = wechatSettingsSchema.extend({
  postsPerPage: z.number().int("postsPerPage must be an integer").optional(),
  commentsEnabled: z.boolean("commentsEnabled must be a boolean").optional(),
  fontStyle: z
    .enum(["pingfang", "classic", "serif", "sans"], {
      error: "Invalid fontStyle. Must be one of: pingfang, classic, serif, sans",
    })
    .optional(),
  siteName: z.string().min(1, "siteName must be a non-empty string").max(255).optional(),
  siteTagline: z.string().max(500).optional(),
  siteDescription: z.string().max(1000).optional(),
  authorEmail: z.string().max(255).optional(),
  twitterHandle: z.string().max(50).optional(),
  socialLinks: z
    .array(z.object({ name: z.string(), url: z.string(), brand: z.string() }))
    .optional(),
});

const opts = { logLabel: "Settings API error", fallbackMessage: "Internal server error" };

export const GET = withApi(async () => jsonResponse(await getSiteSettings(getDb())), opts);

export const PUT = withApi(async (request) => {
  const parsed = await parseJsonBody(request, settingsUpdateSchema);
  if (!parsed.ok) return parsed.response;

  const { wechat_name, wechat_qr_image_url, wechat_avatar_url, ...rest } = parsed.data;
  const definedRest = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  ) as UpdateSiteSettingsInput;

  const input: UpdateSiteSettingsInput = {
    ...definedRest,
    ...(wechat_name !== undefined && { wechatName: wechat_name }),
    ...(wechat_qr_image_url !== undefined && { wechatQrImageUrl: wechat_qr_image_url }),
    ...(wechat_avatar_url !== undefined && { wechatAvatarUrl: wechat_avatar_url }),
  };
  return jsonResponse(await updateSiteSettings(getDb(), input));
}, opts);
