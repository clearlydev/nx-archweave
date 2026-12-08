// `prettier --check` on one file of the e2e workspace, with the workspace's own Prettier and config
// (create-nx-workspace installs Prettier and writes .prettierrc with singleQuote).

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** `file` is relative to `workspace`. `differs`: Prettier would rewrite it; `error`: Prettier
 * couldn't check it; `no-prettier`: the workspace has none to run. */
export function prettierCheck(workspace, file) {
  let bin;
  try {
    bin = join(dirname(createRequire(join(workspace, 'package.json')).resolve('prettier/package.json')), 'bin/prettier.cjs');
  } catch {
    return { status: 'no-prettier', output: '' };
  }
  const result = spawnSync(process.execPath, [bin, '--check', file], { cwd: workspace, encoding: 'utf-8' });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return { status: result.status === 0 ? 'ok' : result.status === 1 ? 'differs' : 'error', output };
}
