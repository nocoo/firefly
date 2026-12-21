const SLUG_CHAR = "[a-z0-9\\u4e00-\\u9fff\\u3400-\\u4dbf\\uf900-\\ufaff]";
const SLUG_RE = new RegExp(`^${SLUG_CHAR}+(?:-${SLUG_CHAR}+)*$`);
const SLUG_MAX = 80;

export type SlugValidationError =
  | { kind: "empty" }
  | { kind: "format" }
  | { kind: "too-long"; max: number }
  | { kind: "duplicate" };

export function validateSlug(
  raw: string,
  existing: ReadonlySet<string>,
): SlugValidationError | null {
  const slug = raw.trim();
  if (!slug) return { kind: "empty" };
  if (slug.length > SLUG_MAX) return { kind: "too-long", max: SLUG_MAX };
  if (!SLUG_RE.test(slug)) return { kind: "format" };
  if (existing.has(slug)) return { kind: "duplicate" };
  return null;
}

export function formatSlugError(err: SlugValidationError): string {
  switch (err.kind) {
    case "empty":
      return "别名不能为空";
    case "format":
      return "别名只能包含小写字母、数字、中文和连字符（不能以连字符开头/结尾或连续连字符）";
    case "too-long":
      return `别名长度不能超过 ${err.max} 个字符`;
    case "duplicate":
      return "别名已存在";
  }
}
