export function buildPageSlots(current: number, total: number): (number | "...")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const slots = new Set<number>([1, total]);
  for (let i = Math.max(1, current - 2); i <= Math.min(total, current + 2); i++) slots.add(i);
  if (current <= 3) {
    for (let i = 1; i <= 4; i++) slots.add(i);
  }
  if (current >= total - 2) {
    for (let i = total - 3; i <= total; i++) slots.add(i);
  }

  const sorted = [...slots].sort((a, b) => a - b);
  const result: (number | "...")[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) result.push("...");
    result.push(sorted[i]);
  }
  return result;
}
