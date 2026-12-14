import { messageOnlyError } from './message-only-error.ts';

/**
 * The error a generator run on its own (`nx g …`) throws after it has printed a report that
 * refused or aborted: nothing was written, and the run exits non-zero with one line that points
 * back to the report, the way init does. A dry run exits the same way. null when the run went
 * ahead. init calls the other generators' run functions, not their entry points, so a refusal
 * inside init stays part of init's own report and exit.
 */
export function refusalFailure(generator: string, outcome: 'refused' | 'aborted' | null): Error | null {
  if (outcome === null) return null;
  return messageOnlyError(`${generator} ${outcome} — nothing was written; see the report above.`);
}
