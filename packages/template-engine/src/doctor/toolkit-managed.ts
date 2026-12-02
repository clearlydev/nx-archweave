import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Whether init set this workspace up: toolkit.config.json records a non-empty `preset`, which
 * only init writes (every release has). Other generators and the user write other keys to the
 * same file (review, aiHosts, agentRules, integrations), so the file existing isn't enough. */
export function isToolkitManaged(root: string): boolean {
  try {
    const config: unknown = JSON.parse(readFileSync(join(root, 'toolkit.config.json'), 'utf-8'));
    if (typeof config !== 'object' || config === null || Array.isArray(config)) return false;
    const preset = (config as Record<string, unknown>)['preset'];
    return typeof preset === 'string' && preset !== '';
  } catch {
    return false;
  }
}
