/**
 * Whether `found` (an installed version, or else a declared range, whose lowest version counts)
 * is below the lowest version of `range`. A spec with no version in it (`latest`, `*`,
 * `workspace:*`) can't be compared and isn't below.
 */
export function belowLowerBound(found: string, range: string): boolean {
  const have = lowestVersion(found);
  const need = lowestVersion(range);
  return have !== undefined && need !== undefined && compare(have, need) < 0;
}

/** The first version in a version or range (`8.20.0`, `^5.90.0`, `>=5 <6` → [5, 0, 0]). */
function lowestVersion(spec: string): number[] | undefined {
  const match = /(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(spec);
  return match ? [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)] : undefined;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
