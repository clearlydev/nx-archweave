import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE_FILE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
/** Output and install folders hold copies of the source or other packages' code. */
const SKIPPED_DIRS = new Set(['node_modules', 'dist', '.next', 'out-tsc']);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/** Whether any source file under `sourceRoot` imports `packageName` or a subpath of it:
 * `from '<pkg>'` (imports, `import type`, re-exports), `import '<pkg>'`, `import('<pkg>')` or
 * `require('<pkg>')`, in either quote. Reads until the first match; an unreadable folder or file
 * counts as no import. */
export function projectImportsPackage(workspaceRoot: string, sourceRoot: string, packageName: string): boolean {
  const specifier = new RegExp(`(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)['"]${escapeRegExp(packageName)}(?:/[^'"]*)?['"]`);
  const visit = (dir: string): boolean => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name) && visit(path)) return true;
      } else if (entry.isFile() && SOURCE_FILE.test(entry.name)) {
        try {
          if (specifier.test(readFileSync(path, 'utf-8'))) return true;
        } catch {
          // unreadable file — no import seen
        }
      }
    }
    return false;
  };
  return visit(join(workspaceRoot, sourceRoot));
}
