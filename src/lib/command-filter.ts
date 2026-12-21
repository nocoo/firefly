export interface FilterableCommand {
  label: string;
  keywords: string[];
}

export function filterCommandsByQuery<T extends FilterableCommand>(
  commands: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...commands];
  return commands.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(q) ||
      cmd.keywords.some((kw) => kw.toLowerCase().includes(q)),
  );
}
