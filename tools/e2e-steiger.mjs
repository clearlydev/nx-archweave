// steiger's result from the output of `nx run <app>:fsd-check`. steiger ends with one summary line:
// "✔ No problems found!", or "Found <n> error(s) and <m> warning(s) (…)" with either part alone. It
// colours the counts when CI is set, so colour codes are stripped first. Nx 24 hides a passing
// task's log unless the run has --output-style=static; without the summary line there is no result.

// SGR colour codes (ESC [ … m), the only escapes steiger's reporter writes
const COLOUR = /\u001b\[[0-9;]*m/g;

/** `{ errors, warnings }` from steiger's summary line, or null when the output has none. */
export function steigerReport(output) {
  const text = output.replace(COLOUR, '');
  if (/No problems found/.test(text)) return { errors: 0, warnings: 0 };
  const summaries = [...text.matchAll(/^\s*Found (\d+ (?:error|warning)s?\b.*)$/gm)];
  const summary = summaries.at(-1)?.[1];
  if (summary === undefined) return null;
  const count = (kind) => Number(new RegExp(`(\\d+) ${kind}s?\\b`).exec(summary)?.[1] ?? 0);
  return { errors: count('error'), warnings: count('warning') };
}
