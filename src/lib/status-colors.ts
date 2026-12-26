import type { BadgeTone } from "@nocoo/basalt/components/badge";
import type { PostStatus } from "@/models/types";

export const STATUS_TONES: Record<PostStatus, BadgeTone> = {
  draft: "warning",
  published: "success",
  private: "info",
  archived: "neutral",
};

export const STATUS_COLORS: Record<PostStatus, string> = {
  draft: "bg-basalt-warning-tint text-basalt-warning",
  published: "bg-basalt-success-tint text-basalt-success",
  private: "bg-basalt-info-tint text-basalt-info",
  archived: "bg-basalt-secondary text-basalt-muted-foreground",
};
