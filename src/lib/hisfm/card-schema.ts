import { z } from "zod";
import { HISFM_EPISODE_URL_RE } from "@/lib/hisfm/podcast-url";

export const HISFM_CARD_API_VERSION = 1;
export const HISFM_MEDIA_HOSTS = ["f.no.mt", "his.fm"] as const;
const DISALLOWED_MEDIA_CHARS = /[\s,]/;

export function parseHisFmCardMediaUrl(value: string): string | null {
  if (DISALLOWED_MEDIA_CHARS.test(value)) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  const allowedHost = (HISFM_MEDIA_HOSTS as readonly string[]).includes(parsed.hostname);
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    parsed.search ||
    parsed.hash ||
    !allowedHost
  ) {
    return null;
  }
  return parsed.href;
}

const zEpisodePageUrl = z.string().refine((s) => HISFM_EPISODE_URL_RE.test(s), {
  message: "invalid his.fm episode page_url",
});

const zMediaUrl = z.string().transform((raw, ctx) => {
  const href = parseHisFmCardMediaUrl(raw);
  if (!href) {
    ctx.addIssue({ code: "custom", message: "invalid his.fm media url" });
    return z.NEVER;
  }
  return href;
});

export const hisFmCardCoverSizeSchema = z.object({
  url: zMediaUrl,
  width: z.number().int().positive(),
});

export const hisFmCardAudioSchema = z
  .object({ url: zMediaUrl, mime: z.string(), bytes: z.number().int().nonnegative().optional() })
  .passthrough();

export const hisFmCardCoverSchema = z
  .object({
    url: zMediaUrl,
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    sizes: z.array(hisFmCardCoverSizeSchema).optional(),
    frame_svg: zMediaUrl.optional(),
  })
  .passthrough();

export const hisFmCardThemeSchema = z
  .object({
    name: z.string().optional(),
    accent: z.string().optional(),
    ink: z.string().optional(),
    paper: z.string().optional(),
  })
  .passthrough();

export const hisFmPublishedCardSchema = z.object({
  v: z.literal(HISFM_CARD_API_VERSION),
  status: z.literal("published"),
  page_url: zEpisodePageUrl,
  title: z.string().min(1),
  description: z.string().optional(),
  show: z.string().optional(),
  column: z.string().optional(),
  episode_label: z.string().optional(),
  published_at: z.string().optional(),
  duration: z.number().int().nonnegative().optional(),
  audio: hisFmCardAudioSchema.optional(),
  cover: hisFmCardCoverSchema,
  theme: hisFmCardThemeSchema.optional(),
});

export type HisFmPublishedCard = z.infer<typeof hisFmPublishedCardSchema>;

export function parseHisFmCardPayload(json: unknown): HisFmPublishedCard | null {
  const parsed = hisFmPublishedCardSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}
