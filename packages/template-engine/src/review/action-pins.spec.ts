import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACTION_PINS } from './action-pins.ts';
import { REVIEW_PROVIDERS } from './provider.ts';

/** `owner/repo` -> its whole pin (`owner/repo@<sha> # <version>`), read from the file Dependabot
 * updates, without going through the generated module. */
function pinnedActionsYml(): Record<string, string> {
  const file = readFileSync(join(__dirname, '../../../../.github/workflows/pinned-actions.yml'), 'utf-8');
  const pins: Record<string, string> = {};
  for (const line of file.split('\n')) {
    const uses = /^\s*(?:- )?uses: (.+)$/.exec(line)?.[1].trim();
    if (uses !== undefined) pins[uses.slice(0, uses.indexOf('@'))] = uses;
  }
  return pins;
}

describe('action pins come from .github/workflows/pinned-actions.yml', () => {
  it('ACTION_PINS is exactly what pinned-actions.yml lists', () => {
    expect({ ...ACTION_PINS }).toEqual(pinnedActionsYml());
  });

  const packageManagers = ['pnpm', 'npm', 'yarn', 'bun'] as const;
  const cases = Object.keys(REVIEW_PROVIDERS).flatMap((provider) => packageManagers.map((packageManager) => [provider, packageManager] as const));

  it.each(cases)('every uses: in the %s workflow (%s) is a pin from pinned-actions.yml, SHA and version comment alike', (provider, packageManager) => {
    const yaml = REVIEW_PROVIDERS[provider as keyof typeof REVIEW_PROVIDERS].buildWorkflowYaml({ mode: 'standard', locale: 'en', maxRounds: 3, packageManager });
    const pins = pinnedActionsYml();
    const uses = yaml
      .split('\n')
      .map((line) => /^\s*(?:- )?uses: (.+)$/.exec(line)?.[1].trim())
      .filter((value): value is string => value !== undefined);
    expect(uses.length).toBeGreaterThan(0);
    for (const value of uses) expect(value).toBe(pins[value.slice(0, value.indexOf('@'))]);
  });
});
