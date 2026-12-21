export function nowEpoch(): number {
  return Math.floor(Date.now() / 1000);
}

export function buildSetClauses<T extends object>(
  input: T,
  fieldMap: Record<string, string>,
): { setClauses: string[]; params: unknown[] } {
  const setClauses: string[] = [];
  const params: unknown[] = [];

  for (const [key, column] of Object.entries(fieldMap)) {
    const value = (input as Record<string, unknown>)[key];
    if (value === undefined) continue;
    setClauses.push(`${column} = ?`);
    params.push(value);
  }

  return { setClauses, params };
}
