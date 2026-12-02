import { ACTION_PINS } from './action-pins.generated.ts';

/** Every action the generated review workflows use, pinned to the commit its version tag
 * pointed at. A tag can be moved to other code at any time; a commit SHA cannot, and these
 * workflows run with repository secrets. The values come from `.github/workflows/pinned-actions.yml`,
 * the file Dependabot updates: the generate-pins target writes `action-pins.generated.ts` from it
 * before this package builds, tests or lints. */
export { ACTION_PINS };

export type PinnedAction = keyof typeof ACTION_PINS;

/** The value of a step's `uses:` key for `action`. */
export function pinnedUses(action: PinnedAction): string {
  return ACTION_PINS[action];
}
