import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectImportsPackage } from './package-imports.ts';

const IMPORT = "import type { ApiHealthResponse } from '@acme/shared-types';\n";

const roots: string[] = [];
function workspace(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'package-imports-'));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});
const imports = (root: string): boolean => projectImportsPackage(root, 'apps/web/src', '@acme/shared-types');

describe('projectImportsPackage — what it reads', () => {
  it('skips Next.js and TypeScript output folders (.next, out-tsc), at any depth', () => {
    expect(imports(workspace({ 'apps/web/src/.next/server/page.js': IMPORT, 'apps/web/src/out-tsc/main.js': IMPORT, 'apps/web/src/a/out-tsc/b.d.ts': IMPORT }))).toBe(false);
    expect(imports(workspace({ 'apps/web/src/next/page.ts': IMPORT }))).toBe(true);
  });

  it.each(['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'])('reads .%s files', (extension) => {
    expect(imports(workspace({ [`apps/web/src/file.${extension}`]: IMPORT }))).toBe(true);
  });

  it.each(['json', 'md', 'vue', 'css', 'ts.snap'])('does not read .%s files', (extension) => {
    expect(imports(workspace({ [`apps/web/src/file.${extension}`]: IMPORT }))).toBe(false);
  });

  it('does not follow symbolic links, to folders or to files', () => {
    const root = workspace({ 'elsewhere/dir/a.ts': IMPORT, 'elsewhere/b.ts': IMPORT, 'apps/web/src/main.ts': 'export {};\n' });
    symlinkSync(join(root, 'elsewhere/dir'), join(root, 'apps/web/src/linked-dir'), 'dir');
    symlinkSync(join(root, 'elsewhere/b.ts'), join(root, 'apps/web/src/linked.ts'), 'file');
    expect(imports(root)).toBe(false);
  });

  it('reads only under the source root it is given', () => {
    expect(imports(workspace({ 'apps/web/main.ts': IMPORT, 'apps/web/src/main.ts': 'export {};\n' }))).toBe(false);
  });

  it('counts an import named inside a comment — a known limit, reported as a warning only', () => {
    expect(imports(workspace({ 'apps/web/src/main.ts': "// import { x } from '@acme/shared-types';\nexport {};\n" }))).toBe(true);
  });
});
