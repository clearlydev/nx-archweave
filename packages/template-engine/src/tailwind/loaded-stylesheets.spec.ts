import { loadedViteStylesheets, viteTailwindEntry, type StylesheetFiles } from './loaded-stylesheets.ts';

/** A file map read the way the generator (Nx Tree) and doctor (disk) read theirs. */
function files(map: Record<string, string>): StylesheetFiles {
  const paths = Object.keys(map);
  return {
    read: (path) => map[path] ?? null,
    isFile: (path) => path in map,
    children: (dir) => [...new Set(paths.filter((path) => path.startsWith(`${dir}/`)).map((path) => path.slice(dir.length + 1).split('/')[0]))],
  };
}
const app = { root: 'apps/web', sourceRoot: 'apps/web/src' };

describe('loadedViteStylesheets', () => {
  it('the stylesheets modules import and index.html links, resolved from the workspace root', () => {
    const loaded = loadedViteStylesheets(
      app,
      files({
        'apps/web/index.html': '<link rel="icon" href="/favicon.ico" />\n<link rel="stylesheet" href="/src/styles.css" />\n<link rel="stylesheet" href="https://cdn.example/x.css" />\n',
        'apps/web/src/main.tsx': "import './tailwind.css';\nimport App from './app/app';\n",
        'apps/web/src/app/app.tsx': "import '../shared/base.css';\nimport styles from './app.module.css';\n",
        'apps/web/src/node_modules/x/index.js': "import './skipped.css';\n",
      }),
    );
    expect(loaded.sort()).toEqual(['apps/web/src/shared/base.css', 'apps/web/src/styles.css', 'apps/web/src/tailwind.css']);
  });

  it('a standalone app at the workspace root', () => {
    const loaded = loadedViteStylesheets({ root: '.', sourceRoot: 'src' }, files({ 'index.html': '<link rel="stylesheet" href="/src/styles.css" />', 'src/main.tsx': '' }));
    expect(loaded).toEqual(['src/styles.css']);
  });
});

describe('viteTailwindEntry', () => {
  it('the app-layer stylesheet when it loads Tailwind, else the first loaded one that does, else null', () => {
    const both = files({
      'apps/web/index.html': '<link rel="stylesheet" href="/src/styles.css" />',
      'apps/web/src/styles.css': '@import "tailwindcss";\n',
      'apps/web/src/app/app.tsx': "import './styles/index.css';\n",
      'apps/web/src/app/styles/index.css': '@import "tailwindcss";\n',
    });
    expect(viteTailwindEntry(app, both)).toBe('apps/web/src/app/styles/index.css');

    const handWired = files({ 'apps/web/index.html': '<link rel="stylesheet" href="/src/styles.css" />', 'apps/web/src/styles.css': "@import 'tailwindcss';\n" });
    expect(viteTailwindEntry(app, handWired)).toBe('apps/web/src/styles.css');

    const notLoaded = files({ 'apps/web/src/main.tsx': '', 'apps/web/src/app/styles/index.css': '@import "tailwindcss";\n' });
    expect(viteTailwindEntry(app, notLoaded)).toBeNull();
  });
});
