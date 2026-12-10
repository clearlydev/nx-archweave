import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runAddFsdLite } from './generator.ts';
import { renderAddFsdLiteReport } from './render.ts';

const FIXTURES = join(__dirname, '../../../../../tools/fixtures/eslint-configs');
const REACT_APP_CONFIG = readFileSync(join(FIXTURES, 'nx-react-app.config.mjs'), 'utf-8');
const ESLINT = 'apps/web/eslint.config.mjs';

/** The frontend app the rule goes into — a package.json project like Nx's own templates. */
function appTree(withEslint = true): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('apps/web/package.json', JSON.stringify({ name: 'web', private: true, nx: { projectType: 'application' } }, null, 2));
  if (withEslint) tree.write(ESLINT, REACT_APP_CONFIG);
  return tree;
}

describe('runAddFsdLite — no folders, a rule', () => {
  it('creates no layer directories or barrels; the guide names where the layers go', () => {
    const tree = appTree();
    const before = tree.listChanges().length;
    const report = runAddFsdLite(tree, { frontend: 'react-vite' });
    expect(report.aborted).toBe(false);
    expect(report.project).toBe('web');
    expect(report.sourceRoot).toBe('apps/web/src');
    expect(tree.exists('apps/web/src')).toBe(false);
    expect(tree.exists('src')).toBe(false);
    expect(tree.listChanges().length).toBe(before); // report-only without --applyEslint
    expect(report.layerGuide).toContain('apps/web/src/features');
    expect(report.layerGuide).toContain('nx g @clearlydev/nx-archweave:feature');
  });

  it("writes the guide's nx commands through the workspace's package manager when it is known", () => {
    const fromLockfile = appTree();
    fromLockfile.write('package-lock.json', '{}');
    const npmGuide = runAddFsdLite(fromLockfile, { frontend: 'react-vite' }).layerGuide;
    expect(npmGuide).toContain('  npm exec nx -- g @clearlydev/nx-archweave:feature --name=<name>');
    expect(npmGuide).toContain('npm exec nx -- g @clearlydev/nx-archweave:widget');

    const fromConfig = appTree();
    fromConfig.write('toolkit.config.json', JSON.stringify({ packageManager: 'bun' }));
    expect(runAddFsdLite(fromConfig, { frontend: 'react-vite' }).layerGuide).toContain('  bun nx g @clearlydev/nx-archweave:feature');

    // unknown: npx nx, the same default as every other generator's printed nx commands
    const unknown = runAddFsdLite(appTree(), { frontend: 'react-vite', locale: 'ko' }).layerGuide;
    expect(unknown).toContain('  npx nx g @clearlydev/nx-archweave:feature');
    expect(unknown).toContain('npx nx g @clearlydev/nx-archweave:widget');
  });

  it('without --applyEslint it is report-only: the snippet carries the import and the entry', () => {
    const tree = appTree();
    const report = runAddFsdLite(tree, { frontend: 'react-vite' });
    expect(report.eslint).toBe('snippet-only');
    expect(report.eslintPath).toBe(ESLINT);
    expect(report.snippet).toContain("import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';");
    expect(report.snippet).toContain("...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src' }),");
    expect(tree.read(ESLINT, 'utf-8')).toBe(REACT_APP_CONFIG);
  });

  it("--applyEslint writes the rule into the app's config, idempotently", () => {
    const tree = appTree();
    const first = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement: 'error' });
    expect(first.eslint).toBe('applied');
    expect(first.snippet).toBeNull();
    const written = tree.read(ESLINT, 'utf-8') as string;
    expect(written).toContain("import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';");
    expect(written).toContain("  ...fsdBoundaries({\n    severity: 'error',\n    cwd: import.meta.dirname,\n    root: 'src',\n  }),\n];");
    const second = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement: 'error' });
    expect(second.eslint).toBe('already-applied');
    expect(tree.read(ESLINT, 'utf-8')).toBe(written);
    // and a later report-only run sees it too
    expect(runAddFsdLite(tree, { frontend: 'react-vite' }).eslint).toBe('already-applied');
  });

  it('--applyEslint keeps a CRLF config CRLF, idempotently', () => {
    const tree = appTree();
    const crlfConfig = REACT_APP_CONFIG.replace(/\r?\n/g, '\r\n');
    tree.write(ESLINT, crlfConfig);
    expect(runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true }).eslint).toBe('applied');
    const written = tree.read(ESLINT, 'utf-8') as string;
    expect(written).toContain("import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';\r\n");
    expect(written).toContain("  ...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src' }),\r\n];");
    expect(written.replace(/\r\n/g, '')).not.toContain('\n');
    expect(runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true }).eslint).toBe('already-applied');
    expect(tree.read(ESLINT, 'utf-8')).toBe(written);
  });

  it('never touches a config shape it does not own, and says so with the snippet', () => {
    const tree = appTree();
    tree.write(ESLINT, "const config = buildConfig();\nexport default config;\n");
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true });
    expect(report.eslint).toBe('degraded-unrecognized');
    expect(report.snippet).toContain('fsdBoundaries');
    expect(tree.read(ESLINT, 'utf-8')).toBe("const config = buildConfig();\nexport default config;\n");
  });

  it('an app without an ESLint config degrades to the snippet', () => {
    const report = runAddFsdLite(appTree(false), { frontend: 'react-vite', applyEslint: true });
    expect(report.eslint).toBe('degraded-unrecognized');
    expect(report.eslintPath).toBeNull();
  });

  it('dryRun previews the apply without writing', () => {
    const tree = appTree();
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, dryRun: true });
    expect(report.eslint).toBe('applied');
    expect(tree.read(ESLINT, 'utf-8')).toBe(REACT_APP_CONFIG);
  });

  it('next: the guide names _pages and no app layer', () => {
    const report = runAddFsdLite(appTree(), { frontend: 'next' });
    expect(report.layerGuide).toContain('apps/web/src/_pages');
    expect(report.layerGuide).not.toMatch(/apps\/web\/src\/app\b/);
  });
});

describe('runAddFsdLite — a rule already there at another severity', () => {
  /** The config a fresh --applyEslint write leaves at this severity. */
  function written(enforcement: 'warn' | 'error'): string {
    const tree = appTree();
    runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement });
    return tree.read(ESLINT, 'utf-8') as string;
  }
  /** A workspace whose app config holds `config`, with `recorded` as toolkit.config.json's fsd.enforcement (none when undefined). */
  function treeWith(config: string, recorded?: 'warn' | 'error'): Tree {
    const tree = appTree();
    tree.write(ESLINT, config);
    if (recorded !== undefined) tree.write('toolkit.config.json', JSON.stringify({ fsd: { enforcement: recorded } }));
    return tree;
  }

  it('with --applyEslint, a rule still at the recorded value changes to the asked one, warn → error, as a fresh write would leave it', () => {
    const tree = treeWith(written('warn'), 'warn');
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement: 'error' });
    expect(report.eslint).toBe('severity-updated');
    expect(report.severity).toEqual({ from: 'warn', to: 'error' });
    expect(report.snippet).toBeNull();
    expect(tree.read(ESLINT, 'utf-8')).toBe(written('error'));
    expect(renderAddFsdLiteReport(report)).toContain(`ESLint: archweave/fsd-boundaries severity warn → error in ${ESLINT}`);
  });

  it('…and error → warn', () => {
    const tree = treeWith(written('error'), 'error');
    expect(runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement: 'warn' }).eslint).toBe('severity-updated');
    expect(tree.read(ESLINT, 'utf-8')).toBe(written('warn'));
  });

  it('without --applyEslint the file is left as it is, and the report says how to change it', () => {
    const tree = treeWith(written('warn'), 'warn');
    const report = runAddFsdLite(tree, { frontend: 'react-vite', enforcement: 'error' });
    expect(report.eslint).toBe('severity-mismatch');
    expect(report.severity).toEqual({ from: 'warn', to: 'error' });
    expect(tree.read(ESLINT, 'utf-8')).toBe(written('warn'));
    const text = renderAddFsdLiteReport(report);
    expect(text).toContain(`ESLint: archweave/fsd-boundaries in ${ESLINT} reports at warn; this run's setting is error`);
    expect(text).toContain('--applyEslint');
  });

  it('dryRun reports the change without writing', () => {
    const tree = treeWith(written('warn'), 'warn');
    expect(runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement: 'error', dryRun: true }).eslint).toBe('severity-updated');
    expect(tree.read(ESLINT, 'utf-8')).toBe(written('warn'));
  });

  it('a rule raised to error by hand (the record still says warn) stays error, even with --applyEslint at warn', () => {
    const tree = treeWith(written('error'), 'warn');
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true });
    expect(report.eslint).toBe('severity-kept');
    expect(report.severity).toEqual({ from: 'error', to: 'warn', reason: 'differs-from-record', recorded: 'warn' });
    expect(tree.read(ESLINT, 'utf-8')).toBe(written('error'));
    expect(renderAddFsdLiteReport(report)).toContain(
      `ESLint: archweave/fsd-boundaries in ${ESLINT} has severity error, not the warn toolkit.config.json records — left as it is (this run's setting is warn; to use the preset's value, change it yourself)`,
    );
  });

  it('nothing recorded (a workspace set up before init recorded it): an asked severity is reported, never written', () => {
    const tree = treeWith(written('warn'));
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement: 'error' });
    expect(report.eslint).toBe('severity-kept');
    expect(report.severity).toEqual({ from: 'warn', to: 'error', reason: 'nothing-recorded' });
    expect(tree.read(ESLINT, 'utf-8')).toBe(written('warn'));
    expect(renderAddFsdLiteReport(report)).toContain(
      `ESLint: archweave/fsd-boundaries in ${ESLINT} has severity warn and toolkit.config.json records none — left as it is (this run's setting is error; to use the preset's value, change it yourself)`,
    );
  });

  it('with no enforcement asked for (no option, none recorded) a rule at error is left alone, quietly', () => {
    const tree = treeWith(written('error'));
    expect(runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true }).eslint).toBe('already-applied');
    expect(tree.read(ESLINT, 'utf-8')).toBe(written('error'));
  });

  it('a severity that is not warn or error is kept and reported, even with --applyEslint', () => {
    const custom = written('warn').replace("severity: 'warn'", "severity: 'off'");
    const tree = treeWith(custom, 'warn');
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, enforcement: 'error' });
    expect(report.eslint).toBe('severity-kept');
    expect(report.severity).toEqual({ from: "'off'", to: 'error', reason: 'not-a-preset-value' });
    expect(tree.read(ESLINT, 'utf-8')).toBe(custom);
    expect(renderAddFsdLiteReport(report)).toContain(`ESLint: archweave/fsd-boundaries in ${ESLINT} has severity 'off' — left as it is (this run's setting is error)`);
  });
});

describe('runAddFsdLite — enforcement resolution', () => {
  it('defaults to warn; toolkit.config.json fsd.enforcement decides; the option wins', () => {
    const tree = appTree();
    expect(runAddFsdLite(tree, { frontend: 'react-vite' }).enforcement).toBe('warn');
    tree.write('toolkit.config.json', JSON.stringify({ fsd: { enforcement: 'error' } }));
    expect(runAddFsdLite(tree, { frontend: 'react-vite' }).enforcement).toBe('error');
    expect(runAddFsdLite(tree, { frontend: 'react-vite', enforcement: 'warn' }).enforcement).toBe('warn');
  });

  it('an unrecognized or unusable value falls back without aborting', () => {
    const tree = appTree();
    tree.write('toolkit.config.json', JSON.stringify({ fsd: { enforcement: 'off' } }));
    expect(runAddFsdLite(tree, { frontend: 'react-vite', enforcement: 'loose' as never }).enforcement).toBe('warn');
    tree.write('toolkit.config.json', '{ not json');
    expect(runAddFsdLite(tree, { frontend: 'react-vite' }).aborted).toBe(false);
  });

  it('inherits locale from toolkit.config.json for the snippet and the guide', () => {
    const tree = appTree();
    tree.write('toolkit.config.json', JSON.stringify({ locale: 'ko' }));
    const report = runAddFsdLite(tree, { frontend: 'react-vite' });
    expect(report.snippet).toContain('직접 넣으세요');
    expect(report.layerGuide).toContain('세그먼트');
  });
});

describe('runAddFsdLite — which app', () => {
  const app = (tree: Tree, dir: string, extra: Record<string, unknown> = {}) =>
    tree.write(`${dir}/package.json`, JSON.stringify({ name: dir.split('/').pop(), nx: { projectType: 'application', ...extra } }));

  it('skips e2e projects and the backend api when looking for the frontend', () => {
    const tree = createTreeWithEmptyWorkspace();
    app(tree, 'apps/shop');
    app(tree, 'apps/shop-e2e');
    app(tree, 'apps/api');
    app(tree, 'apps/server', { tags: ['scope:backend'] });
    expect(runAddFsdLite(tree, { frontend: 'react-vite' }).project).toBe('shop');
  });

  it('a standalone workspace (a declared root application) uses the root config and src/', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('project.json', JSON.stringify({ name: 'solo', projectType: 'application', sourceRoot: 'src' }));
    tree.write('eslint.config.mjs', REACT_APP_CONFIG);
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true });
    expect(report.project).toBe('solo');
    expect(report.eslintPath).toBe('eslint.config.mjs');
    expect(report.eslint).toBe('applied');
    expect(report.layerGuide).toContain('src/features');
  });

  it('a root-level app whose source root is the app itself gets root: "." in its config', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('web/project.json', JSON.stringify({ name: 'web', projectType: 'application', sourceRoot: 'web' }));
    tree.write('web/eslint.config.mjs', REACT_APP_CONFIG);
    const report = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true });
    expect(report.eslint).toBe('applied');
    expect(tree.read('web/eslint.config.mjs', 'utf-8')).toContain("...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: '.' }),");
  });

  it('the paste snippet names the app source root too', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('web/project.json', JSON.stringify({ name: 'web', projectType: 'application', sourceRoot: 'web/app' }));
    expect(runAddFsdLite(tree, { frontend: 'react-vite' }).snippet).toContain("root: 'app'");
  });

  it('refuses, writing nothing, with more than one frontend app — and --project picks one', () => {
    const tree = createTreeWithEmptyWorkspace();
    app(tree, 'apps/web');
    app(tree, 'apps/admin');
    tree.write('apps/admin/eslint.config.mjs', REACT_APP_CONFIG);
    const refused = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true });
    expect(refused.aborted).toBe(true);
    expect(refused.appRefusal).toEqual({ reason: 'ambiguous-frontend', candidates: ['admin', 'web'] });
    expect(tree.read('apps/admin/eslint.config.mjs', 'utf-8')).toBe(REACT_APP_CONFIG);
    const picked = runAddFsdLite(tree, { frontend: 'react-vite', applyEslint: true, project: 'admin' });
    expect(picked.project).toBe('admin');
    expect(picked.eslint).toBe('applied');
  });

  it('refuses an unknown --project and a workspace without a frontend app', () => {
    const tree = createTreeWithEmptyWorkspace();
    expect(runAddFsdLite(tree, { frontend: 'react-vite' }).appRefusal).toEqual({ reason: 'no-frontend-app', otherProjects: [] });
    app(tree, 'apps/web');
    expect(runAddFsdLite(tree, { frontend: 'react-vite', project: 'nope' }).appRefusal).toEqual({ reason: 'project-not-found', project: 'nope' });
  });
});

describe('runAddFsdLite — frontend resolution', () => {
  it("without --frontend, toolkit.config.json's frontend (init records it) decides; none recorded asks for the flag", () => {
    const tree = appTree();
    expect(() => runAddFsdLite(tree, {})).toThrow('add-fsd-lite: pass --frontend=react-vite|next');
    tree.write('toolkit.config.json', '{ "frontend": "next" }\n');
    expect(runAddFsdLite(tree, {}).layerGuide).toContain('_pages');
  });

  it('a backend-only workspace (frontend none recorded) is refused — there is no frontend to structure', () => {
    const tree = appTree();
    tree.write('toolkit.config.json', '{ "frontend": "none", "backend": "nest" }\n');
    expect(() => runAddFsdLite(tree, {})).toThrow('backend-only workspace');
  });
});

describe('runAddFsdLite — --steiger', () => {
  function workspace(): Tree {
    const tree = appTree();
    tree.write('package.json', JSON.stringify({ name: 'ws', private: true, devDependencies: { nx: '23.1.0' } }, null, 2) + '\n');
    tree.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n");
    return tree;
  }

  it('writes the config, the fsd-check target (package.json nx.targets here) and the devDependencies, and names the install command', () => {
    const tree = workspace();
    const report = runAddFsdLite(tree, { frontend: 'react-vite', steiger: true });
    expect(report.steiger).toMatchObject({ config: 'created', target: 'added', targetPath: 'apps/web/package.json', dependencies: 'added', installCommand: 'pnpm install --no-frozen-lockfile' });
    expect(tree.read('apps/web/steiger.config.mjs', 'utf-8')).toContain('fsd.configs.recommended');
    const app = JSON.parse(tree.read('apps/web/package.json', 'utf-8') as string);
    expect(app.nx.targets['fsd-check']).toEqual({ command: 'steiger src', options: { cwd: '{projectRoot}' } });
    expect(app.nx.projectType).toBe('application'); // the rest of the nx field survives
    const root = JSON.parse(tree.read('package.json', 'utf-8') as string);
    expect(root.devDependencies).toEqual({ nx: '23.1.0', steiger: '^0.10.0', '@feature-sliced/steiger-plugin': '^0.8.0' });
    expect(tree.read('package.json', 'utf-8')).toMatch(/^ {2}"devDependencies"/m);
  });

  it('an older steiger already there is reported with the command that raises it, never changed', () => {
    const tree = workspace();
    tree.write('package.json', JSON.stringify({ name: 'ws', private: true, devDependencies: { nx: '23.1.0', steiger: '^0.7.0', '@feature-sliced/steiger-plugin': '^0.8.0' } }, null, 2) + '\n');
    const before = tree.read('package.json', 'utf-8');
    const declared = runAddFsdLite(tree, { frontend: 'react-vite', steiger: true });
    expect(declared.steiger?.dependencies).toBe('present');
    expect(declared.steiger?.outdated).toMatch(/^steiger \^0\.7\.0 is older than add-fsd-lite --steiger sets up \(\^0\.10\.0\): .*zod 3\.25\.x.*GHSA-mrhx-c7xc-m3w5/);
    expect(declared.steiger?.outdated).toMatch(/raise it with: pnpm add -D -w steiger@\^0\.10\.0$/);
    expect(tree.read('package.json', 'utf-8')).toBe(before);
    expect(renderAddFsdLiteReport(declared)).toContain(`  ${declared.steiger?.outdated}`);
    // the installed version counts first, and the command follows the package manager
    tree.write('node_modules/steiger/package.json', JSON.stringify({ name: 'steiger', version: '0.7.1' }));
    tree.delete('pnpm-lock.yaml');
    tree.write('package-lock.json', '{}');
    expect(runAddFsdLite(tree, { frontend: 'react-vite', steiger: true }).steiger?.outdated).toMatch(/^steiger 0\.7\.1 is older.*raise it with: npm install -D steiger@\^0\.10\.0$/);
  });

  it('a steiger at or above ^0.10.0, or one added just now, is not reported', () => {
    const tree = workspace();
    expect(runAddFsdLite(tree, { frontend: 'react-vite', steiger: true }).steiger?.outdated).toBeUndefined();
    tree.write('package.json', JSON.stringify({ name: 'ws', private: true, devDependencies: { steiger: '^0.11.0' } }, null, 2) + '\n');
    const report = runAddFsdLite(tree, { frontend: 'react-vite', steiger: true });
    expect(report.steiger?.dependencies).toBe('added');
    expect(report.steiger?.outdated).toBeUndefined();
  });

  it('without a known package manager: the run command uses npx nx, the install command stays pnpm (with a note)', () => {
    const tree = workspace();
    tree.delete('pnpm-lock.yaml');
    const report = runAddFsdLite(tree, { frontend: 'react-vite', steiger: true });
    expect(report.steiger).toMatchObject({ installCommand: 'pnpm install --no-frozen-lockfile', runCommand: 'npx nx run <project>:fsd-check', installAssumed: true });
    expect(renderAddFsdLiteReport(report)).toContain("install commands assume pnpm; use your package manager's form");
  });

  it('is idempotent, keeps a config with other content, and goes into project.json when there is one', () => {
    const tree = workspace();
    tree.write('apps/web/project.json', JSON.stringify({ name: 'web', projectType: 'application', targets: { build: { command: 'vite build' } } }, null, 2) + '\n');
    runAddFsdLite(tree, { frontend: 'react-vite', steiger: true });
    const second = runAddFsdLite(tree, { frontend: 'react-vite', steiger: true });
    expect(second.steiger).toMatchObject({ config: 'unchanged', target: 'present', targetPath: 'apps/web/project.json', dependencies: 'present' });
    const project = JSON.parse(tree.read('apps/web/project.json', 'utf-8') as string);
    expect(Object.keys(project.targets)).toEqual(['build', 'fsd-check']);
    const crlf = (tree.read('apps/web/steiger.config.mjs', 'utf-8') as string).replace(/\n/g, '\r\n');
    tree.write('apps/web/steiger.config.mjs', crlf);
    expect(runAddFsdLite(tree, { frontend: 'react-vite', steiger: true }).steiger?.config).toBe('unchanged');
    expect(tree.read('apps/web/steiger.config.mjs', 'utf-8')).toBe(crlf);
    tree.write('apps/web/steiger.config.mjs', 'export default [];\n');
    expect(runAddFsdLite(tree, { frontend: 'react-vite', steiger: true }).steiger?.config).toBe('kept');
    expect(tree.read('apps/web/steiger.config.mjs', 'utf-8')).toBe('export default [];\n');
  });

  it('next: the config turns the _pages typo rule off; dryRun writes nothing; without the flag nothing steiger happens', () => {
    const tree = workspace();
    tree.write('toolkit.config.json', JSON.stringify({ frontend: 'next' }));
    const dry = runAddFsdLite(tree, { steiger: true, dryRun: true });
    expect(dry.steiger?.config).toBe('created');
    expect(tree.exists('apps/web/steiger.config.mjs')).toBe(false);
    runAddFsdLite(tree, { steiger: true });
    expect(tree.read('apps/web/steiger.config.mjs', 'utf-8')).toContain("'fsd/typo-in-layer-name': 'off'");
    expect(runAddFsdLite(workspace(), { frontend: 'react-vite' }).steiger).toBeNull();
  });

  it('an unparseable root package.json leaves the dependencies unrecognized without touching anything else', () => {
    const tree = workspace();
    tree.write('package.json', '{ not json');
    const report = runAddFsdLite(tree, { frontend: 'react-vite', steiger: true });
    expect(report.steiger?.dependencies).toBe('unrecognized');
    expect(report.steiger?.target).toBe('added');
    expect(tree.read('package.json', 'utf-8')).toBe('{ not json');
  });
});

describe('runAddFsdLite — a framework nx-archweave does not recognise', () => {
  it('--frontend=generic applies the common rules and says the framework was not recognised', () => {
    const report = runAddFsdLite(appTree(), { frontend: 'generic', applyEslint: true });
    expect(report.eslint).toBe('applied');
    expect(report.frontend).toBe('generic');
    expect(report.layerGuide).toContain('pages');
    expect(renderAddFsdLiteReport(report)).toContain('framework not recognised — the common FSD rules apply, with no framework-specific layer names');
  });
});

describe('runAddFsdLite — when no frontend app is found', () => {
  it('lists the projects it passed over and how to pick one', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('web/project.json', JSON.stringify({ name: 'web', projectType: 'library' }));
    const report = runAddFsdLite(tree, { frontend: 'react-vite' });
    expect(report.appRefusal).toEqual({ reason: 'no-frontend-app', otherProjects: ['web'] });
    const output = renderAddFsdLiteReport(report);
    expect(output).toContain('--project=<name>');
    expect(output).toContain('      - web');
    expect(output).not.toContain('@nx/react:app');
  });

  it('suggests creating an app only when the workspace has no project at all', () => {
    const output = renderAddFsdLiteReport(runAddFsdLite(createTreeWithEmptyWorkspace(), { frontend: 'react-vite' }));
    expect(output).toContain('create one');
  });

  it('accepts --project for a root app Nx does not list', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('package.json', JSON.stringify({ name: 'shop', private: true, dependencies: { next: '15.0.0' } }));
    tree.write('next.config.mjs', 'export default {};\n');
    expect(runAddFsdLite(tree, { frontend: 'next', project: 'shop' })).toMatchObject({ aborted: false, project: 'shop', sourceRoot: 'src' });
  });
});

describe('runAddFsdLite — Expo', () => {
  it('names the platform suffixes, so index.ios.tsx counts as a public API', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('apps/mobile/project.json', JSON.stringify({ name: 'mobile', projectType: 'application', sourceRoot: 'apps/mobile/src' }));
    tree.write('apps/mobile/app.json', JSON.stringify({ expo: { name: 'mobile' } }));
    tree.write('apps/mobile/eslint.config.mjs', REACT_APP_CONFIG);
    const report = runAddFsdLite(tree, { frontend: 'expo', applyEslint: true });
    expect(report.eslint).toBe('applied');
    expect(tree.read('apps/mobile/eslint.config.mjs', 'utf-8')).toContain(
      "    root: 'src',\n    platformSuffixes: ['ios', 'android', 'native', 'web'],\n  }),",
    );
  });

  // Nx's Expo app has no file-system router: src/app is FSD's app layer itself.
  it('keeps the app layer in app/ for an Expo app without expo-router', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('apps/mobile/project.json', JSON.stringify({ name: 'mobile', projectType: 'application', sourceRoot: 'apps/mobile/src' }));
    tree.write('apps/mobile/app.json', JSON.stringify({ expo: { name: 'mobile' } }));
    tree.write('apps/mobile/package.json', JSON.stringify({ name: 'mobile', dependencies: { expo: '*' } }));
    const report = runAddFsdLite(tree, { frontend: 'expo', steiger: true });
    expect(report.layerGuide).toContain('apps/mobile/src/app ');
    expect(report.layerGuide).not.toContain('_app');
    expect(tree.read('apps/mobile/steiger.config.mjs', 'utf-8')).not.toContain('_app');
  });

  it('moves the app layer to _app/ when expo-router owns app/', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('apps/mobile/project.json', JSON.stringify({ name: 'mobile', projectType: 'application', sourceRoot: 'apps/mobile/src' }));
    tree.write('apps/mobile/app.json', JSON.stringify({ expo: { name: 'mobile' } }));
    tree.write('apps/mobile/package.json', JSON.stringify({ name: 'mobile', dependencies: { expo: '*', 'expo-router': '*' } }));
    const report = runAddFsdLite(tree, { frontend: 'expo', steiger: true });
    expect(report.layerGuide).toContain('apps/mobile/src/_app ');
    expect(tree.read('apps/mobile/steiger.config.mjs', 'utf-8')).toContain('_app');
  });
});

describe('runAddFsdLite — Next.js routers', () => {
  it("tells the rule that pages/ is Next.js's router, not the FSD layer", () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('web/project.json', JSON.stringify({ name: 'web', projectType: 'application', sourceRoot: 'web/src' }));
    tree.write('web/next.config.js', 'module.exports = {};\n');
    tree.write('web/eslint.config.mjs', REACT_APP_CONFIG);
    runAddFsdLite(tree, { frontend: 'next', applyEslint: true });
    expect(tree.read('web/eslint.config.mjs', 'utf-8')).toContain("    root: 'src',\n    routerDirs: ['pages'],\n  }),");
  });
});
