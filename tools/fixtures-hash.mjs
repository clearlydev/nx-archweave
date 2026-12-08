// Prints one hash over the files in the tools/fixtures folders named on the command line. Nx never
// hashes tools/fixtures (.nxignore keeps its broken and duplicate fixture projects out of the
// graph), so the tests that read fixtures take this as a runtime input.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, 'fixtures');
const hash = createHash('sha256');
for (const folder of process.argv.slice(2).sort()) {
  const dir = join(root, folder);
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort()) {
    hash.update(relative(root, entry)).update('\0').update(readFileSync(entry)).update('\0');
  }
}
console.log(hash.digest('hex'));
