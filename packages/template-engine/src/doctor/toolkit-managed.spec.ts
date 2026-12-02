import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isToolkitManaged } from './toolkit-managed.ts';

describe('isToolkitManaged — init recorded a preset', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'toolkit-managed-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const managedWith = (text: string | null) => {
    if (text !== null) writeFileSync(join(root, 'toolkit.config.json'), text);
    return isToolkitManaged(root);
  };

  it('a recorded preset makes the workspace managed', () => {
    expect(managedWith('{ "preset": "team" }')).toBe(true);
    expect(managedWith('{ "preset": "a-preset-from-a-later-release", "review": {} }')).toBe(true);
  });

  it.each([
    ['no file', null],
    ['only policy keys', '{ "review": { "enabled": true }, "aiHosts": ["codex"], "integrations": { "enabled": ["ponytail"] } }'],
    ['an empty preset', '{ "preset": "" }'],
    ['a preset that is not a string', '{ "preset": 1 }'],
    ['not a JSON object', '[1]'],
    ['not JSON at all', '{ "preset": '],
  ])('%s: not managed', (_case, text) => {
    expect(managedWith(text)).toBe(false);
  });
});
