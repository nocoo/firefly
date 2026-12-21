export class BodyFieldTypeError extends Error {
  readonly field: string;

  constructor(field: string) {
    super(`Expected string or null for ${field}`);
    this.name = "BodyFieldTypeError";
    this.field = field;
  }
}

export function readOptionalBodyString(
  body: Record<string, unknown>,
  camelKey: string,
  snakeKey: string,
): string | null | undefined {
  for (const key of [camelKey, snakeKey]) {
    if (!Object.hasOwn(body, key)) continue;
    const value = body[key];
    if (value === null) return null;
    if (typeof value !== "string") throw new BodyFieldTypeError(key);
    return value;
  }
  return undefined;
}
