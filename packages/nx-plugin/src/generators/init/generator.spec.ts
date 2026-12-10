import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { buildPresetConfig, composeAgentRules, renderAgentRulesBlock, rulesFilesFor } from '@nx-archweave/template-engine';
import { initGenerator, runInit, type InitDeps } from './generator.ts';
import { renderInitReport } from './render.ts';
import { runAddAgentRules } from '../add-agent-rules/generator.ts';
import { runAddFsdLite } from '../add-fsd-lite/generator.ts';

/** A workspace with one frontend app — add-fsd-lite puts the layers in its source root. */
function appTree(): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('apps/web/package.json', JSON.stringify({ name: 'web', private: true, nx: { projectType: 'application' } }, null, 2));
  return tree;
}

const BROKEN_MARKERS = '<!-- nx-archweave:agent-rules start -->\nhalf a block\n';
const CLEAN: InitDeps = { workingTreeChanges: () => [] };
const DIRTY: InitDeps = { workingTreeChanges: () => ['README.md'] };

function section(report: ReturnType<typeof runInit>, id: 'fsd' | 'agentRules' | 'githubTemplates' | 'review' | 'backend') {
  return report.sections.find((s) => s.id === id);
}

describe('runInit — dirty tree refusal', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
  });

  it('refuses and writes nothing when the tree is dirty', () => {
    const before = tree.listChanges().length;
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, DIRTY);
    expect(report.refused).toBe(true);
    expect(report.cleanTree).toBe(false);
    expect(report.sections).toEqual([]);
    expect(tree.listChanges().length).toBe(before);
  });

  it('carries the uncommitted files into the report', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, { workingTreeChanges: () => ['package.json', 'pnpm-lock.yaml'] });
    expect(report.refused).toBe(true);
    expect(report.dirtyFiles).toEqual(['package.json', 'pnpm-lock.yaml']);
  });

  it('refuses when git could not be run, with no file list', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, { workingTreeChanges: () => null });
    expect(report.refused).toBe(true);
    expect(report.dirtyFiles).toBeUndefined();
  });

  it('never even calls workingTreeChanges when dryRun is set', () => {
    const before = tree.listChanges().length;
    const workingTreeChanges = jest.fn(() => ['README.md']);
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', dryRun: true }, { workingTreeChanges });
    expect(workingTreeChanges).not.toHaveBeenCalled();
    expect(report.refused).toBe(false);
    expect(report.cleanTree).toBe(true);
    expect(tree.listChanges().length).toBe(before);
  });

  it('allowDirty runs the full pipeline against a dirty tree, recording that the tree was dirty', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', allowDirty: true }, DIRTY);
    expect(report.refused).toBe(false);
    expect(report.cleanTree).toBe(false);
    expect(report.allowDirty).toBe(true);
    expect(report.sections).toHaveLength(5);
    expect(tree.listChanges().length).toBeGreaterThan(0);
  });

  it('dirtyFromCaller alone never lets a dirty tree through — the refusal still fires and nothing is written', () => {
    const before = tree.listChanges().length;
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', dirtyFromCaller: true }, DIRTY);
    expect(report.refused).toBe(true);
    expect(report.cleanTree).toBe(false);
    expect(report.sections).toEqual([]);
    expect(tree.listChanges().length).toBe(before);
  });

  it('dirtyFromCaller with allowDirty runs exactly like allowDirty alone, recording both', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', allowDirty: true, dirtyFromCaller: true }, DIRTY);
    const plain = runInit(appTree(), { preset: 'solo', frontend: 'react-vite', allowDirty: true }, DIRTY);
    expect(report.refused).toBe(false);
    expect(report.cleanTree).toBe(false);
    expect(report.dirtyFromCaller).toBe(true);
    expect(plain.dirtyFromCaller).toBe(false);
    expect(report.sections.map((s) => s.id)).toEqual(plain.sections.map((s) => s.id));
    expect(report.written).toEqual(plain.written);
  });

  it('allowDirty on a clean tree behaves like a normal run (cleanTree stays true)', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', allowDirty: true }, CLEAN);
    expect(report.refused).toBe(false);
    expect(report.cleanTree).toBe(true);
    expect(report.allowDirty).toBe(true);
  });
});

describe('runInit — preset compositions', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
  });

  it('quick-start: fsd + agent-rules(simple) + github-templates(pr-only), review off by default', () => {
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    expect(report.refused).toBe(false);

    const fsd = section(report, 'fsd');
    expect(fsd?.enabled).toBe(true);
    expect(fsd?.report?.kind).toBe('fsd');

    const agentRules = section(report, 'agentRules');
    expect(agentRules?.enabled).toBe(true);
    if (agentRules?.report?.kind === 'agentRules') {
      expect(agentRules.report.report.files.map((f) => f.filePath)).toEqual(['CLAUDE.md']);
    } else {
      throw new Error('expected agentRules report');
    }

    const github = section(report, 'githubTemplates');
    if (github?.report?.kind === 'githubTemplates') {
      expect(github.report.report.files.map((f) => f.filePath)).toEqual(['.github/PULL_REQUEST_TEMPLATE.md']);
    } else {
      throw new Error('expected githubTemplates report');
    }

    const review = section(report, 'review');
    expect(review?.enabled).toBe(false);
    expect(review?.report).toBeNull();
  });

  it('solo, an alias of quick-start: agent rules for the default host, pr-only github templates, review off, a note', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);

    const agentRules = section(report, 'agentRules');
    if (agentRules?.report?.kind === 'agentRules') {
      expect(agentRules.report.report.files.map((f) => f.filePath)).toEqual(['CLAUDE.md']);
      expect(agentRules.report.report.teamRules).toBe(false);
    } else {
      throw new Error('expected agentRules report');
    }
    const fsd = section(report, 'fsd');
    if (fsd?.report?.kind === 'fsd') {
      expect(fsd.report.report.enforcement).toBe('warn');
    } else {
      throw new Error('expected fsd report');
    }
    expect(section(report, 'review')).toMatchObject({ enabled: false, report: null, keptFiles: [] });
    expect(tree.exists('.github/workflows/claude-code-review.yml')).toBe(false);
    expect(renderInitReport(report)).toContain('Note: solo is now an alias of quick-start');
    // the recorded value stays what was passed, so a rerun changes nothing
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).preset).toBe('solo');
    expect(renderInitReport(runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN))).not.toContain('alias');
  });

  it('team: issue+pr github templates, review on (standard mode), error-level enforcement, team rules section', () => {
    const report = runInit(tree, { preset: 'team', frontend: 'next' }, CLEAN);

    const github = section(report, 'githubTemplates');
    if (github?.report?.kind === 'githubTemplates') {
      expect(github.report.report.files.map((f) => f.filePath).sort()).toEqual(
        ['.github/ISSUE_TEMPLATE/bug-report.yml', '.github/ISSUE_TEMPLATE/feature-request.yml', '.github/PULL_REQUEST_TEMPLATE.md'].sort(),
      );
    } else {
      throw new Error('expected githubTemplates report');
    }

    const fsd = section(report, 'fsd');
    if (fsd?.report?.kind === 'fsd') {
      expect(fsd.report.report.enforcement).toBe('error');
      expect(fsd.report.report.layerGuide).toContain('apps/web/src/_pages');
      // no --applyEslint: report-only, the snippet carries the team severity
      expect(fsd.report.report.eslint).toBe('snippet-only');
      expect(fsd.report.report.snippet).toContain("severity: 'error'");
    } else {
      throw new Error('expected fsd report');
    }

    const agentRules = section(report, 'agentRules');
    if (agentRules?.report?.kind === 'agentRules') {
      expect(agentRules.report.report.teamRules).toBe(true);
    } else {
      throw new Error('expected agentRules report');
    }
    const expectedTeamDoc = composeAgentRules({ files: ['CLAUDE.md'], locale: 'en', teamRules: true, fsdStructure: true });
    expect(tree.read('CLAUDE.md', 'utf-8')).toBe(`${renderAgentRulesBlock(expectedTeamDoc[0].content)}\n`);
    expect(tree.exists('AGENTS.md')).toBe(false); // the default host reads CLAUDE.md only

    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.review.mode).toBe('standard');
  });

  it('every enabled section matches buildPresetConfig\'s own output exactly (no content literals in init)', () => {
    const config = buildPresetConfig({
      preset: 'team',
      frontend: 'react-vite',
      backend: 'none',
      locale: 'en',
      packageManager: 'pnpm',
      reviewEnabled: undefined,
    });
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const agentRules = section(report, 'agentRules');
    if (agentRules?.report?.kind === 'agentRules') {
      expect(agentRules.report.report.files.map((f) => f.filePath)).toEqual(rulesFilesFor(config.aiHosts));
      expect(agentRules.report.report.teamRules).toBe(config.agentRules.teamRules);
    } else {
      throw new Error('expected agentRules report');
    }
    const fsd = section(report, 'fsd');
    if (fsd?.report?.kind === 'fsd') {
      expect(fsd.report.report.enforcement).toBe(config.fsd.enforcement);
    } else {
      throw new Error('expected fsd report');
    }
  });
});

describe('runInit — toolkit.config.json records the preset choices', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
  });

  it('team: fsd.enforcement=error and agentRules.teamRules=true land next to the review field', () => {
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.fsd).toEqual({ enforcement: 'error' });
    expect(config.agentRules).toEqual({ teamRules: true });
    expect(config.aiHosts).toEqual(['claude-code']);
    expect(config.review.mode).toBe('standard'); // add-review's field survives the merge
    expect(report.config).toEqual({ action: 'updated', fields: ['locale', 'preset', 'frontend', 'fsd.enforcement', 'agentRules.teamRules', 'aiHosts'], notRecorded: [] });
  });

  it('quick-start (review off): the file is created for the recorded choices alone', () => {
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    // no lockfile and no flag: pnpm is only a guess, so it is not recorded
    expect(config).toEqual({
      locale: 'en',
      preset: 'quick-start',
      frontend: 'react-vite',
      fsd: { enforcement: 'warn' },
      agentRules: { teamRules: false },
      aiHosts: ['claude-code'],
    });
    expect(report.config?.action).toBe('created');
  });

  it('merges into an existing config, preserving unrelated keys, sibling keys, and indentation', () => {
    tree.write('toolkit.config.json', '{\n    "locale": "en",\n    "fsd": {\n        "custom": 1\n    }\n}\n');
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite', review: false }, CLEAN);
    const raw = tree.read('toolkit.config.json', 'utf-8') as string;
    const config = JSON.parse(raw);
    expect(config.locale).toBe('en');
    expect(config.fsd).toEqual({ custom: 1, enforcement: 'error' });
    expect(config.agentRules).toEqual({ teamRules: true });
    expect(raw).toMatch(/^ {4}"locale"/m);
    expect(raw.endsWith('\n')).toBe(true);
    expect(report.config?.action).toBe('updated');
  });

  it('the standalone generators then resolve the recorded values on a rerun (the regression the write exists for)', () => {
    runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const changesAfterInit = tree.listChanges().length;
    // bare reruns — no flags — must see the team choices through toolkit.config.json
    const agentRules = runAddAgentRules(tree, {});
    const fsd = runAddFsdLite(tree, { frontend: 'react-vite' });
    expect(agentRules.teamRules).toBe(true);
    expect(agentRules.files.every((f) => f.action === 'unchanged')).toBe(true);
    expect(fsd.enforcement).toBe('error');
    expect(tree.exists('CLAUDE.generated.md')).toBe(false);
    expect(tree.listChanges().length).toBe(changesAfterInit);
  });

  it('locale is recorded, and every later generator writes in it', () => {
    runInit(tree, { preset: 'solo', frontend: 'next', locale: 'ko' }, CLEAN);
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).locale).toBe('ko');
    const changesAfterInit = tree.listChanges().length;
    // a bare rerun of add-agent-rules keeps Korean: nothing changes
    expect(runAddAgentRules(tree, {}).locale).toBe('ko');
    expect(tree.listChanges().length).toBe(changesAfterInit);
  });

  it('a recorded locale nx-archweave does not know falls back to en and is corrected; dryRun records nothing', () => {
    tree.write('toolkit.config.json', '{ "locale": "fr" }\n');
    expect(runInit(tree, { preset: 'solo', frontend: 'next', dryRun: true }, CLEAN).config?.action).toBe('updated');
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).locale).toBe('fr');
    runInit(tree, { preset: 'solo', frontend: 'next' }, CLEAN);
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).locale).toBe('en');
  });

  it('a bare init rerun takes the recorded preset and frontend; flags still win; nothing recorded asks for the flag', () => {
    runInit(tree, { preset: 'team', frontend: 'next' }, CLEAN);
    const bare = runInit(tree, {}, CLEAN);
    expect(bare).toMatchObject({ preset: 'team', frontend: 'next' });
    expect(bare.config?.action).toBe('unchanged');
    expect(runInit(tree, { preset: 'solo' }, CLEAN).preset).toBe('solo');
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).preset).toBe('solo');
    expect(() => runInit(appTree(), {}, CLEAN)).toThrow('init: pass --preset=quick-start|solo|team');
    expect(() => runInit(appTree(), { preset: 'solo' }, CLEAN)).toThrow('init: pass --frontend=react-vite|next');
  });

  it('a recorded value nx-archweave does not know is ignored: no frontend left asks for the flag', () => {
    tree.write('toolkit.config.json', '{ "preset": "solo", "frontend": "vue" }\n');
    expect(() => runInit(tree, {}, CLEAN)).toThrow('init: pass --frontend=react-vite|next');
  });

  it('packageManager: a lockfile beats the recorded one (a switch is respected); the recorded one beats the pnpm guess', () => {
    tree.write('toolkit.config.json', '{ "packageManager": "bun" }\n');
    expect(runInit(tree, { preset: 'solo', frontend: 'next' }, CLEAN).packageManager).toBe('bun');
    tree.write('package-lock.json', '{}');
    expect(runInit(tree, { preset: 'solo', frontend: 'next' }, CLEAN).packageManager).toBe('npm');
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).packageManager).toBe('npm');
  });

  it('reviewProvider: the option wins, then the recorded one, then the first AI host\'s', () => {
    runInit(tree, { preset: 'quick-start', review: true, frontend: 'next', aiHosts: ['codex'] }, CLEAN);
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).review.provider).toBe('gpt');
    runInit(tree, { preset: 'quick-start', review: true, frontend: 'next', reviewProvider: 'gemini' }, CLEAN);
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).review.provider).toBe('gemini');
    runInit(tree, { preset: 'quick-start', review: true, frontend: 'next' }, CLEAN);
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).review.provider).toBe('gemini');
  });

  it('reviewProvider: --aiHosts with another first host re-derives it; the same first host keeps the recorded one', () => {
    runInit(tree, { preset: 'quick-start', review: true, frontend: 'next', aiHosts: ['claude-code'], reviewProvider: 'gemini' }, CLEAN);
    const provider = () => JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).review.provider;
    runInit(tree, { preset: 'quick-start', review: true, frontend: 'next', aiHosts: ['claude-code', 'codex'] }, CLEAN);
    expect(provider()).toBe('gemini');
    runInit(tree, { preset: 'quick-start', review: true, frontend: 'next', aiHosts: ['codex'] }, CLEAN);
    expect(provider()).toBe('gpt');
  });

  it('a bare init rerun keeps the recorded locale; --locale still wins', () => {
    runInit(tree, { preset: 'solo', frontend: 'next', locale: 'ko' }, CLEAN);
    expect(runInit(tree, { preset: 'solo', frontend: 'next' }, CLEAN).config?.action).toBe('unchanged');
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).locale).toBe('ko');
    runInit(tree, { preset: 'solo', frontend: 'next', locale: 'en' }, CLEAN);
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).locale).toBe('en');
  });

  it('an unusable config is left alone and reported, never rewritten', () => {
    tree.write('toolkit.config.json', '{ not json');
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    expect(tree.read('toolkit.config.json', 'utf-8')).toBe('{ not json');
    expect(report.config?.action).toBe('unrecognized');
    expect(renderInitReport(report)).toContain('toolkit.config.json');
  });

  it('dryRun computes the outcome but writes nothing', () => {
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite', dryRun: true }, CLEAN);
    expect(tree.exists('toolkit.config.json')).toBe(false);
    expect(report.config?.action).toBe('created');
  });

  it('a second run finds the fields already recorded and writes nothing', () => {
    runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const before = tree.read('toolkit.config.json', 'utf-8');
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    expect(tree.read('toolkit.config.json', 'utf-8')).toBe(before);
    expect(report.config?.action).toBe('unchanged');
  });

  it('records only what was actually applied: agent rules whose markers cannot be placed keep teamRules and aiHosts out', () => {
    tree.write('CLAUDE.md', BROKEN_MARKERS);
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.fsd).toEqual({ enforcement: 'error' });
    expect(config.agentRules).toBeUndefined();
    expect(config.aiHosts).toBeUndefined();
    expect(report.config?.fields).toEqual(['locale', 'preset', 'frontend', 'fsd.enforcement']);
    expect(report.config?.notRecorded).toEqual([
      {
        fields: ['agentRules.teamRules', 'aiHosts'],
        reason: 'the agent rules markers in CLAUDE.md could not be placed',
        reruns: [{ note: 'fix the markers, then', rerun: 'add-agent-rules --teamRules --hosts=claude-code' }],
      },
    ]);
    const rendered = renderInitReport(report);
    expect(rendered).toContain('not recorded: agentRules.teamRules, aiHosts — the agent rules markers in CLAUDE.md could not be placed. Record them with:');
    expect(rendered).toContain('    fix the markers, then: npx nx g @clearlydev/nx-archweave:add-agent-rules --teamRules --hosts=claude-code');
  });

  it('records only what was actually applied: an aborted fsd section keeps enforcement out', () => {
    tree.write('apps/admin/package.json', JSON.stringify({ name: 'admin', nx: { projectType: 'application' } }));
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.fsd).toBeUndefined();
    expect(config.agentRules).toEqual({ teamRules: true });
    expect(report.config?.fields).toEqual(['locale', 'preset', 'frontend', 'agentRules.teamRules', 'aiHosts']);
    expect(report.config?.notRecorded).toEqual([
      { fields: ['fsd.enforcement'], reason: 'the FSD section aborted', reruns: [{ note: null, rerun: 'add-fsd-lite --enforcement=error' }] },
    ]);
    const rendered = renderInitReport(report);
    expect(rendered).toContain('not recorded: fsd.enforcement — the FSD section aborted. Once resolved, record it with:');
    expect(rendered).toContain('    npx nx g @clearlydev/nx-archweave:add-fsd-lite --enforcement=error');
  });

  it('both sections disabled: nothing to record, nothing written, nothing rendered', () => {
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', fsd: false, agentRules: false }, CLEAN);
    expect(tree.exists('toolkit.config.json')).toBe(false);
    expect(report.config).toEqual({ action: 'skipped', fields: [], notRecorded: [] });
    expect(renderInitReport(report)).not.toContain('toolkit.config.json');
  });

  it('both sections enabled but neither applied: nothing recorded, but the block says why', () => {
    tree.write('apps/admin/package.json', JSON.stringify({ name: 'admin', nx: { projectType: 'application' } }));
    tree.write('CLAUDE.md', BROKEN_MARKERS);
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    expect(tree.exists('toolkit.config.json')).toBe(false);
    expect(report.config?.action).toBe('skipped');
    expect(report.config?.notRecorded.flatMap((n) => n.fields)).toEqual(['fsd.enforcement', 'agentRules.teamRules', 'aiHosts']);
    const rendered = renderInitReport(report);
    expect(rendered).toContain('not recorded: fsd.enforcement — the FSD section aborted.');
    expect(rendered).toContain('not recorded: agentRules.teamRules, aiHosts — the agent rules markers in CLAUDE.md could not be placed.');
  });
});

describe('runInit — a preset change on a workspace whose FSD rule is already wired', () => {
  const ESLINT = 'apps/web/eslint.config.mjs';
  const REACT_APP_CONFIG = readFileSync(join(__dirname, '../../../../../tools/fixtures/eslint-configs/nx-react-app.config.mjs'), 'utf-8');
  /** A workspace init set up with this preset and --applyEslint, committed. */
  function setUp(preset: 'quick-start' | 'team'): Tree {
    const tree = appTree();
    tree.write(ESLINT, REACT_APP_CONFIG);
    runInit(tree, { preset, frontend: 'react-vite', applyEslint: true }, CLEAN);
    return tree;
  }
  const severityIn = (tree: Tree) => /severity: '(\w+)'/.exec(tree.read(ESLINT, 'utf-8') as string)?.[1];
  const recordedIn = (tree: Tree) => (JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string) as { fsd?: { enforcement?: string } }).fsd?.enforcement;
  const fsdEslint = (report: ReturnType<typeof runInit>) => {
    const fsd = section(report, 'fsd');
    return fsd?.report?.kind === 'fsd' ? fsd.report.report.eslint : undefined;
  };

  it('quick-start → team with --applyEslint: the rule reports at error, as a fresh team workspace has it, and error is recorded', () => {
    const tree = setUp('quick-start');
    expect([severityIn(tree), recordedIn(tree)]).toEqual(['warn', 'warn']);
    const report = runInit(tree, { preset: 'team', applyEslint: true }, CLEAN);
    expect(fsdEslint(report)).toBe('severity-updated');
    expect(tree.read(ESLINT, 'utf-8')).toBe(setUp('team').read(ESLINT, 'utf-8'));
    expect(recordedIn(tree)).toBe('error');
    expect(renderInitReport(report)).toContain(`ESLint: archweave/fsd-boundaries severity warn → error in ${ESLINT}`);
  });

  it('team → quick-start with --applyEslint: back to warn', () => {
    const tree = setUp('team');
    expect(severityIn(tree)).toBe('error');
    runInit(tree, { preset: 'quick-start', applyEslint: true }, CLEAN);
    expect(tree.read(ESLINT, 'utf-8')).toBe(setUp('quick-start').read(ESLINT, 'utf-8'));
    expect(recordedIn(tree)).toBe('warn');
  });

  it('quick-start → team without --applyEslint: the file stays at warn, warn stays recorded, and the report says how to change both', () => {
    const tree = setUp('quick-start');
    const before = tree.read(ESLINT, 'utf-8');
    const report = runInit(tree, { preset: 'team' }, CLEAN);
    expect(tree.read(ESLINT, 'utf-8')).toBe(before);
    expect(fsdEslint(report)).toBe('severity-mismatch');
    expect(recordedIn(tree)).toBe('warn');
    const text = renderInitReport(report);
    expect(text).toContain(`not recorded: fsd.enforcement — ${ESLINT} still reports at warn (this run had no --applyEslint)`);
    expect(text).toContain('@clearlydev/nx-archweave:init --preset=team --applyEslint');
    expect(text).toContain(`${ESLINT}: archweave/fsd-boundaries stays at warn (this run's setting is error)`);
    // …and that command does it
    expect(fsdEslint(runInit(tree, { preset: 'team', applyEslint: true }, CLEAN))).toBe('severity-updated');
    expect([severityIn(tree), recordedIn(tree)]).toEqual(['error', 'error']);
  });

  it("raised to error by hand, as FSD Lite's \"start with warnings\" says: a quick-start rerun with --applyEslint keeps it", () => {
    const tree = setUp('quick-start');
    tree.write(ESLINT, (tree.read(ESLINT, 'utf-8') as string).replace("severity: 'warn'", "severity: 'error'"));
    const report = runInit(tree, { preset: 'quick-start', applyEslint: true }, CLEAN);
    expect(severityIn(tree)).toBe('error');
    expect(fsdEslint(report)).toBe('severity-kept');
    expect(recordedIn(tree)).toBe('warn');
    expect(renderInitReport(report)).toContain(`${ESLINT}: archweave/fsd-boundaries has severity error, not the warn toolkit.config.json records — left as it is (this run's setting is warn; to use the preset's value, change it yourself)`);
  });

  it('a workspace with the rule but nothing recorded (set up before init recorded it): reported, never written', () => {
    const tree = setUp('quick-start');
    tree.delete('toolkit.config.json');
    const before = tree.read(ESLINT, 'utf-8');
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite', applyEslint: true }, CLEAN);
    expect(tree.read(ESLINT, 'utf-8')).toBe(before);
    expect(fsdEslint(report)).toBe('severity-kept');
    expect(recordedIn(tree)).toBeUndefined();
    expect(renderInitReport(report)).toContain('has severity warn and toolkit.config.json records none');
  });
});

describe('initGenerator --strict — a severity the user chose is not something left undone', () => {
  const ESLINT = 'apps/web/eslint.config.mjs';
  const REACT_APP_CONFIG = readFileSync(join(__dirname, '../../../../../tools/fixtures/eslint-configs/nx-react-app.config.mjs'), 'utf-8');
  beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());
  function quickStart(): Tree {
    const tree = appTree();
    tree.write(ESLINT, REACT_APP_CONFIG);
    runInit(tree, { preset: 'quick-start', frontend: 'react-vite', applyEslint: true }, CLEAN);
    return tree;
  }
  const strict = async (tree: Tree, options: Parameters<typeof initGenerator>[1]) => {
    const callback = await initGenerator(tree, { ...options, strict: true }, CLEAN);
    if (typeof callback === 'function') callback();
  };
  const raise = (tree: Tree, from: string, to: string) => tree.write(ESLINT, (tree.read(ESLINT, 'utf-8') as string).replace(`severity: '${from}'`, `severity: ${to}`));

  it("FSD Lite's \"start with warnings\": raised to error by hand, then init --strict passes, with or without --applyEslint", async () => {
    const tree = quickStart();
    raise(tree, 'warn', "'error'");
    await expect(strict(tree, { preset: 'quick-start' })).resolves.toBeUndefined();
    await expect(strict(tree, { preset: 'quick-start', applyEslint: true })).resolves.toBeUndefined();
    expect(tree.read(ESLINT, 'utf-8')).toContain("severity: 'error'");
  });

  it("a value no preset writes, or nothing recorded, passes --strict too", async () => {
    const off = quickStart();
    raise(off, 'warn', "'off'");
    await expect(strict(off, { preset: 'team', applyEslint: true })).resolves.toBeUndefined();
    const unrecorded = quickStart();
    unrecorded.delete('toolkit.config.json');
    await expect(strict(unrecorded, { preset: 'team', frontend: 'react-vite', applyEslint: true })).resolves.toBeUndefined();
  });

  it('a preset change not applied yet (no --applyEslint) still fails --strict', async () => {
    await expect(strict(quickStart(), { preset: 'team' })).rejects.toThrow("init --strict: init couldn't do everything you asked for (1 item) — see the report above.");
  });
});

describe('runInit — toggle overrides', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
  });

  it('forces review on for quick-start when review: true is passed', () => {
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', review: true }, CLEAN);
    expect(section(report, 'review')?.enabled).toBe(true);
  });

  it('forces review off for team when review: false is passed', () => {
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite', review: false }, CLEAN);
    expect(section(report, 'review')?.enabled).toBe(false);
  });

  it('skips fsd entirely when fsd: false is passed', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', fsd: false }, CLEAN);
    expect(section(report, 'fsd')?.enabled).toBe(false);
    expect(section(report, 'fsd')?.report).toBeNull();
    expect(tree.exists('apps/web/src/shared/index.ts')).toBe(false);
  });

  it('skips agent-rules entirely when agentRules: false is passed', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', agentRules: false }, CLEAN);
    expect(section(report, 'agentRules')?.enabled).toBe(false);
    expect(tree.exists('CLAUDE.md')).toBe(false);
  });

  it('skips github-templates entirely when githubTemplates: false is passed', () => {
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', githubTemplates: false }, CLEAN);
    expect(section(report, 'githubTemplates')?.enabled).toBe(false);
    expect(tree.exists('.github/PULL_REQUEST_TEMPLATE.md')).toBe(false);
  });
});

// The fsd-throw-folding behavior is covered in
// generator.fsd-abort.spec.ts, which needs a module-level jest.mock of
// '../add-fsd-lite/generator.js' that would otherwise poison every other test in this
// file (jest.mock is file-scoped; jest.spyOn can't redefine this build's named exports).

describe('runInit — idempotent rerun', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
  });

  it('a second identical run reports every section as already-satisfied and writes nothing new', () => {
    runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const changesAfterFirst = tree.listChanges().length;

    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);

    expect(tree.listChanges().length).toBe(changesAfterFirst);
    const fsd = section(report, 'fsd');
    if (fsd?.report?.kind === 'fsd') {
      expect(['snippet-only', 'already-applied']).toContain(fsd.report.report.eslint);
    }
    const agentRules = section(report, 'agentRules');
    if (agentRules?.report?.kind === 'agentRules') {
      expect(agentRules.report.report.files.every((f) => f.action === 'unchanged')).toBe(true);
    }
    const github = section(report, 'githubTemplates');
    if (github?.report?.kind === 'githubTemplates') {
      expect(github.report.report.files.every((f) => f.action === 'unchanged')).toBe(true);
    }
    const review = section(report, 'review');
    if (review?.report?.kind === 'review') {
      expect(review.report.report.workflowAction).toBe('unchanged');
      expect(review.report.report.configAction).toBe('unchanged');
    }
  });
});

describe('runInit — dryRun', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
  });

  it('previews every enabled section and writes nothing', () => {
    const before = tree.listChanges().length;
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite', dryRun: true }, CLEAN);
    expect(report.dryRun).toBe(true);
    expect(tree.listChanges().length).toBe(before);
    for (const s of report.sections) {
      if (s.report?.kind === 'fsd') expect(s.report.report.dryRun).toBe(true);
      if (s.report?.kind === 'agentRules') expect(s.report.report.dryRun).toBe(true);
      if (s.report?.kind === 'githubTemplates') expect(s.report.report.dryRun).toBe(true);
      if (s.report?.kind === 'review') expect(s.report.report.dryRun).toBe(true);
    }
  });
});

describe('initGenerator — top-level wiring', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('dryRun never returns a callback, even though nothing was written anyway', async () => {
    const before = tree.listChanges().length;
    const callback = await initGenerator(tree, { preset: 'solo', frontend: 'react-vite', dryRun: true });
    expect(callback).toBeUndefined();
    expect(tree.listChanges().length).toBe(before);
  });

  it('a virtual tree (non-existent real root) treats a failed git check as dirty and refuses', async () => {
    const before = tree.listChanges().length;
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(initGenerator(tree, { preset: 'solo', frontend: 'react-vite' })).rejects.toThrow('init refused');
    expect(tree.listChanges().length).toBe(before);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('could not determine the working tree status'));
  });
});

describe('runInit — backend section', () => {
  function treeWithApiApp(): Tree {
    const tree = appTree();
    tree.write('apps/web/project.json', `${JSON.stringify({ name: 'web', projectType: 'application', tags: [] }, null, 2)}\n`);
    tree.write('apps/api/project.json', `${JSON.stringify({ name: 'api', projectType: 'application', tags: [] }, null, 2)}\n`);
    tree.write('package.json', `${JSON.stringify({ name: 'my-app', private: true }, null, 2)}\n`);
    tree.write('tsconfig.base.json', `${JSON.stringify({ compilerOptions: { paths: {} } }, null, 2)}\n`);
    return tree;
  }

  it('a rerun wires the api app toolkit.config.json records', () => {
    const tree = treeWithApiApp();
    tree.delete('apps/api/project.json');
    tree.write('apps/backend/project.json', `${JSON.stringify({ name: 'backend', projectType: 'application', tags: [] }, null, 2)}\n`);
    tree.write('apps/backend/src/main.ts', "import { NestFactory } from '@nestjs/core';\n");
    tree.write('toolkit.config.json', `${JSON.stringify({ api: { root: 'apps/backend' } }, null, 2)}\n`);
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', backend: 'nest' }, CLEAN);
    const backend = section(report, 'backend');
    const added = backend?.report?.kind === 'backend' ? backend.report.report : null;
    expect([added?.refused, added?.apiName]).toEqual([undefined, 'backend']);
    expect(JSON.parse(tree.read('apps/backend/project.json', 'utf-8') ?? '{}').tags).toContain('scope:backend');
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') ?? '{}').api).toEqual({ root: 'apps/backend' });
  });

  it('runs the backend section when backend is express, forwarding applyEslint', () => {
    const tree = treeWithApiApp();
    const report = runInit(
      tree,
      { preset: 'solo', frontend: 'react-vite', backend: 'express', applyEslint: true },
      CLEAN,
    );
    const backend = section(report, 'backend');
    expect(backend?.enabled).toBe(true);
    expect(backend?.report?.kind).toBe('backend');
    if (backend?.report?.kind === 'backend') {
      expect(backend.report.report.refused).toBeUndefined();
      expect(backend.report.report.sharedTypes).toBe('created');
    }
    expect(tree.exists('libs/shared-types/src/index.ts')).toBe(true);
  });

  it('the agent rules name exactly the role tags add-backend put on the projects, configured names included', () => {
    const tree = treeWithApiApp();
    tree.write('toolkit.config.json', JSON.stringify({ boundaries: { tags: { frontend: 'type:web', backend: 'type:api', shared: 'type:shared' } } }));
    runInit(tree, { preset: 'solo', frontend: 'react-vite', backend: 'express', applyEslint: true }, CLEAN);
    const tagsOf = (path: string): string[] => {
      const parsed = JSON.parse(tree.read(path, 'utf-8')!) as { tags?: string[]; nx?: { tags?: string[] } };
      return parsed.tags ?? parsed.nx?.tags ?? [];
    };
    const rules = tree.read('CLAUDE.md', 'utf-8')!;
    const apiTag = tagsOf('apps/api/project.json').find((tag) => tag.startsWith('type:'));
    const sharedTag = tagsOf('libs/shared-types/package.json').find((tag) => tag.startsWith('type:'));
    expect(apiTag).toBe('type:api');
    expect(sharedTag).toBe('type:shared');
    expect(rules).toContain(`\`type:web\` projects never import \`${apiTag}\` projects`);
    expect(rules).toContain(`--tags=${sharedTag}`);
    expect(rules).not.toContain('scope:frontend');
  });

  it("backend 'none' leaves the report and the tree with zero backend traces", () => {
    const tree = appTree();
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', backend: 'none' }, CLEAN);
    expect(report.sections.find((s) => s.id === 'backend')?.enabled).toBe(false);
    expect(tree.exists('libs/shared-types/src/index.ts')).toBe(false);
    const rendered = renderInitReport(report);
    expect(rendered).not.toContain('add-backend');
    expect(rendered).not.toContain('shared-types');
  });

  it("backend omitted equals backend 'none' — the post-rename baseline (regression)", () => {
    const omitted = runInit(appTree(), { preset: 'quick-start', review: true, frontend: 'react-vite' }, CLEAN);
    const explicit = runInit(appTree(), { preset: 'quick-start', review: true, frontend: 'react-vite', backend: 'none' }, CLEAN);
    expect(renderInitReport(explicit)).toBe(renderInitReport(omitted));
    expect(renderInitReport(omitted)).toMatchSnapshot();
  });

  it("backend 'none' writes exactly the same file set as an omitted backend", () => {
    const treeOmitted = appTree();
    const treeNone = appTree();
    runInit(treeOmitted, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    runInit(treeNone, { preset: 'solo', frontend: 'react-vite', backend: 'none' }, CLEAN);
    const paths = (t: Tree) => t.listChanges().map((c) => c.path).sort();
    expect(paths(treeNone)).toEqual(paths(treeOmitted));
  });
});

describe('runInit — backend-only workspaces (frontend none)', () => {
  function backendOnlyTree(): Tree {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('apps/api/project.json', `${JSON.stringify({ name: 'api', projectType: 'application', tags: [] }, null, 2)}\n`);
    tree.write('package.json', `${JSON.stringify({ name: '@be/source', private: true }, null, 2)}\n`);
    tree.write('tsconfig.base.json', `${JSON.stringify({ compilerOptions: { paths: {} } }, null, 2)}\n`);
    return tree;
  }

  it('skips FSD (even with --fsd), wires the api without a frontend tag, and records frontend none', () => {
    const tree = backendOnlyTree();
    const report = runInit(tree, { preset: 'team', frontend: 'none', backend: 'nest', fsd: true, applyEslint: true }, CLEAN);
    expect(section(report, 'fsd')?.enabled).toBe(false);
    expect(tree.exists('apps/web')).toBe(false);
    const backend = section(report, 'backend');
    if (backend?.report?.kind !== 'backend') throw new Error('backend section missing');
    expect(backend.report.report.refused).toBeUndefined();
    expect(backend.report.report.frontendProject).toBeUndefined();
    expect(JSON.parse(tree.read('apps/api/project.json', 'utf-8')!).tags).toEqual(['scope:backend']);
    // the agent rules name exactly the tag add-backend just put on the api
    expect(tree.read('CLAUDE.md', 'utf-8')).toContain('`scope:frontend` projects never import `scope:backend` projects');
    const rendered = renderInitReport(report);
    expect(rendered).toContain('init (preset: team, frontend: none, backend: nest)');
    expect(rendered).toContain('skipped (backend-only workspace — no frontend to structure)');
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8')!)).toMatchObject({ frontend: 'none', backend: 'nest' });
  });

  it('a bare rerun keeps the recorded frontend none and backend', () => {
    const tree = backendOnlyTree();
    runInit(tree, { preset: 'solo', frontend: 'none', backend: 'express' }, CLEAN);
    const rerun = runInit(tree, {}, CLEAN);
    expect(rerun).toMatchObject({ frontend: 'none', backend: 'express' });
  });

  it('frontend none without a backend is refused up front', () => {
    expect(() => runInit(appTree(), { preset: 'solo', frontend: 'none' }, CLEAN)).toThrow('--backend=express|nest');
  });
});

describe('runInit — packageManager threading', () => {
  it('detects npm from the lockfile when no option is passed', () => {
    const tree = appTree();
    tree.write('package-lock.json', '{}\n');
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', allowDirty: true, dryRun: true }, { workingTreeChanges: () => [] });
    expect(report.packageManager).toBe('npm');
  });

  it('an explicit option outranks detection, and no signals default to pnpm', () => {
    const tree = appTree();
    tree.write('package-lock.json', '{}\n');
    const explicit = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', allowDirty: true, dryRun: true, packageManager: 'pnpm' }, { workingTreeChanges: () => [] });
    expect(explicit.packageManager).toBe('pnpm');
    const bare = runInit(appTree(), { preset: 'quick-start', frontend: 'react-vite', allowDirty: true, dryRun: true }, { workingTreeChanges: () => [] });
    expect(bare.packageManager).toBe('pnpm');
  });
});

it('threads the resolved packageManager into the review workflow', () => {
  const tree = appTree(); // lockfile-less: detection alone would say pnpm
  const report = runInit(
    tree,
    { preset: 'quick-start', review: true, frontend: 'react-vite', allowDirty: true, packageManager: 'npm' },
    { workingTreeChanges: () => [] },
  );
  expect(report.refused).toBe(false);
  const workflow = tree.read('.github/workflows/claude-code-review.yml', 'utf-8');
  expect(workflow).toContain('npm ci');
  expect(workflow).not.toContain('pnpm/action-setup');
});

describe('runInit — AI hosts', () => {
  let tree: Tree;
  beforeEach(() => {
    tree = appTree();
  });

  it('the picked hosts decide the rules files, are recorded, and the first one picks the review provider', () => {
    const report = runInit(tree, { preset: 'quick-start', review: true, frontend: 'react-vite', aiHosts: ['gemini-cli', 'claude-code'] }, CLEAN);
    const agentRules = section(report, 'agentRules');
    if (agentRules?.report?.kind !== 'agentRules') throw new Error('expected agentRules report');
    expect(agentRules.report.report.files.map((f) => f.filePath)).toEqual(['CLAUDE.md', 'AGENTS.md']);
    const review = section(report, 'review');
    if (review?.report?.kind !== 'review') throw new Error('expected review report');
    expect(review.report.report.workflowPath).toBe('.github/workflows/gemini-code-review.yml');
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.aiHosts).toEqual(['gemini-cli', 'claude-code']);
  });

  it("without --aiHosts, the hosts recorded in toolkit.config.json are kept (and their review provider)", () => {
    tree.write('toolkit.config.json', JSON.stringify({ aiHosts: ['codex'] }));
    const report = runInit(tree, { preset: 'quick-start', review: true, frontend: 'react-vite' }, CLEAN);
    const agentRules = section(report, 'agentRules');
    if (agentRules?.report?.kind !== 'agentRules') throw new Error('expected agentRules report');
    expect(agentRules.report.report.files.map((f) => f.filePath)).toEqual(['AGENTS.md']);
    expect(tree.exists('CLAUDE.md')).toBe(false);
    const review = section(report, 'review');
    if (review?.report?.kind !== 'review') throw new Error('expected review report');
    expect(review.report.report.workflowPath).toBe('.github/workflows/gpt-code-review.yml');
    expect(JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string).aiHosts).toEqual(['codex']);
  });

  it("an existing CLAUDE.md (Nx's own) keeps its content; our block is appended, no .generated.md", () => {
    const nx = '<!-- nx configuration start-->\n# Nx\n<!-- nx configuration end-->\n';
    tree.write('CLAUDE.md', nx);
    runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    const claude = tree.read('CLAUDE.md', 'utf-8') as string;
    expect(claude.startsWith(nx)).toBe(true);
    expect(claude).toMatch(/<!-- nx-archweave:agent-rules start hash=[0-9a-f]{12} -->/);
    expect(tree.exists('CLAUDE.generated.md')).toBe(false);
  });
});

describe('runInit — the files this run wrote', () => {
  it('separates files it created from files it modified, ignoring changes pending before it ran', () => {
    const tree = appTree();
    tree.write('apps/admin/package.json', JSON.stringify({ name: 'admin', nx: { projectType: 'application' } }));
    const pendingBefore = new Set(tree.listChanges().map((change) => change.path));
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.written?.created).toContain('toolkit.config.json');
    expect(report.written?.created).toContain('.github/PULL_REQUEST_TEMPLATE.md');
    for (const path of report.written?.created ?? []) expect(pendingBefore.has(path)).toBe(false);
    expect(report.written?.created).toEqual([...(report.written?.created ?? [])].sort());
    const output = renderInitReport(report);
    expect(output).toContain('One or more sections aborted.');
    expect(output).toContain('    toolkit.config.json');
    expect(output).not.toContain('git restore .');
  });

  it('lists a file that existed before the run and was changed as modified', () => {
    const tree = appTree();
    tree.write('CLAUDE.md', '# Team notes\n');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.written?.modified).toContain('CLAUDE.md');
    expect(report.written?.created).not.toContain('CLAUDE.md');
    expect(report.written?.modified).not.toContain('nx.json');
  });
});

describe('runInit — the frontend when --frontend is not passed', () => {
  it('uses the framework found in the one frontend app', () => {
    const tree = appTree();
    tree.write('apps/web/next.config.js', 'module.exports = {};\n');
    expect(runInit(tree, { preset: 'solo' }, CLEAN).frontend).toBe('next');
  });

  it('still asks when the app is not recognised', () => {
    expect(() => runInit(appTree(), { preset: 'solo' }, CLEAN)).toThrow('init: pass --frontend=react-vite|next|expo|generic|none');
  });
});

describe('runInit — --project picks the frontends', () => {
  function twoApps(): Tree {
    const tree = appTree();
    tree.write('apps/admin/package.json', JSON.stringify({ name: 'admin', nx: { projectType: 'application' } }));
    tree.write('apps/admin/next.config.js', 'module.exports = {};\n');
    return tree;
  }

  it('runs the FSD section once per project and records each frontend with its framework', () => {
    const tree = twoApps();
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', project: 'web,admin' }, CLEAN);
    const fsd = report.sections.filter((s) => s.id === 'fsd');
    expect(fsd.map((s) => s.report?.kind === 'fsd' && s.report.report.project)).toEqual(['web', 'admin']);
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.frontends).toEqual([
      { project: 'web', framework: 'react-vite', sourceRoot: 'apps/web/src' },
      { project: 'admin', framework: 'next', sourceRoot: 'apps/admin/src' },
    ]);
    expect(config.fsd).toEqual({ enforcement: 'warn' });
  });

  it('accepts the projects as a list too', () => {
    const report = runInit(twoApps(), { preset: 'solo', frontend: 'react-vite', project: ['web', 'admin'] }, CLEAN);
    expect(report.sections.filter((s) => s.id === 'fsd')).toHaveLength(2);
  });

  it('an add-backend refusal shows in the aborted banner', () => {
    const tree = twoApps();
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', backend: 'express', project: 'web' }, CLEAN);
    expect(renderInitReport(report)).toContain('One or more sections aborted.');
  });
});

describe('initGenerator — exit codes', () => {
  function ambiguous(): Tree {
    const tree = appTree();
    tree.write('apps/admin/package.json', JSON.stringify({ name: 'admin', nx: { projectType: 'application' } }));
    return tree;
  }
  /** A hand-edited agent-rules block: init keeps it, so something is left for the user. */
  function handEdited(): Tree {
    const tree = appTree();
    tree.write('CLAUDE.md', `${renderAgentRulesBlock('## My own rules\n')}\n`.replace('## My own rules', '## My own rules, edited'));
    return tree;
  }
  let logs: string[];
  beforeEach(() => {
    logs = [];
    jest.spyOn(console, 'log').mockImplementation((line: string) => {
      logs.push(line);
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function thrown(run: () => Promise<unknown>): Promise<Error> {
    try {
      const callback = await run();
      if (typeof callback === 'function') (callback as () => void)();
    } catch (error) {
      return error as Error;
    }
    throw new Error('expected init to fail');
  }

  it('a refused run fails after printing the report, and writes nothing', async () => {
    const tree = appTree();
    const before = tree.listChanges().length;
    const error = await thrown(() => initGenerator(tree, { preset: 'solo', frontend: 'react-vite' }, DIRTY));
    expect(error.message).toBe('init refused: the working tree has uncommitted changes — see the report above.');
    expect(logs.join('\n')).toContain('Refused');
    expect(tree.listChanges().length).toBe(before);
  });

  it('an aborted section fails from the callback, after the other sections wrote their files', async () => {
    const tree = ambiguous();
    const callback = await initGenerator(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(tree.exists('CLAUDE.md')).toBe(true);
    expect(typeof callback).toBe('function');
    expect(() => (callback as () => void)()).toThrow('init: a section aborted (add-fsd-lite) — see the report above.');
  });

  it('a toolkit.config.json that is not a JSON object fails the run: the next generators read their choices from it', async () => {
    const tree = appTree();
    tree.write('toolkit.config.json', '[]\n');
    const callback = await initGenerator(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(tree.read('toolkit.config.json', 'utf-8')).toBe('[]\n');
    expect(() => (callback as () => void)()).toThrow('init: a section aborted (toolkit.config.json) — see the report above.');
  });

  it('a dry run with an aborted section fails right away, after printing the report', async () => {
    await expect(initGenerator(ambiguous(), { preset: 'solo', frontend: 'react-vite', dryRun: true }, CLEAN)).rejects.toThrow(
      'init: a section aborted (add-fsd-lite)',
    );
    expect(logs.join('\n')).toContain('dry run');
  });

  it('something left for the user is not a failure without --strict', async () => {
    const tree = handEdited();
    const callback = await initGenerator(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    expect(() => (callback as () => void)()).not.toThrow();
    expect(logs.join('\n')).toContain('Skipped to keep your changes:');
  });

  it('--strict fails when init could not do something it was asked for', async () => {
    const tree = handEdited();
    const callback = await initGenerator(tree, { preset: 'team', frontend: 'react-vite', strict: true }, CLEAN);
    expect(tree.exists('toolkit.config.json')).toBe(true);
    expect(() => (callback as () => void)()).toThrow("init --strict: init couldn't do everything you asked for (1 item) — see the report above.");
  });

  it('--strict in a dry run fails right away', async () => {
    await expect(initGenerator(handEdited(), { preset: 'team', frontend: 'react-vite', strict: true, dryRun: true }, CLEAN)).rejects.toThrow('init --strict');
  });

  it('--strict passes a run that did everything, including a snippet-only ESLint outcome (no --applyEslint)', async () => {
    const callback = await initGenerator(appTree(), { preset: 'team', frontend: 'react-vite', strict: true }, CLEAN);
    expect(() => (callback as () => void)()).not.toThrow();
  });

  it('an aborted section and leftovers under --strict report the abort', async () => {
    const tree = ambiguous();
    tree.write('CLAUDE.md', `${renderAgentRulesBlock('## My own rules\n')}\n`.replace('## My own rules', '## My own rules, edited'));
    const callback = await initGenerator(tree, { preset: 'team', frontend: 'react-vite', strict: true }, CLEAN);
    expect(() => (callback as () => void)()).toThrow('init: a section aborted (add-fsd-lite)');
  });

  it("the error carries no stack, so Nx's last line is the message (no --verbose hint)", async () => {
    const error = await thrown(() => initGenerator(appTree(), { preset: 'solo', frontend: 'react-vite' }, DIRTY));
    expect(error.stack ?? '').toBe('');
    const callback = await initGenerator(ambiguous(), { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    const fromCallback = await thrown(async () => callback);
    expect(fromCallback.stack ?? '').toBe('');
  });
});

describe('runInit — the recorded frontends are read back', () => {
  it('a bare rerun sets up the frontends the first --project run recorded', () => {
    const tree = appTree();
    tree.write('apps/admin/package.json', JSON.stringify({ name: 'admin', nx: { projectType: 'application' } }));
    runInit(tree, { preset: 'solo', frontend: 'react-vite', project: 'web,admin' }, CLEAN);
    const rerun = runInit(tree, {}, CLEAN);
    const fsd = rerun.sections.filter((s) => s.id === 'fsd');
    expect(fsd.map((s) => s.report?.kind === 'fsd' && !s.report.report.aborted)).toEqual([true, true]);
  });
});

describe('runInit — a hand-edited agent-rules block', () => {
  it('records no agent-rules choice the block does not carry', () => {
    const tree = appTree();
    tree.write('CLAUDE.md', `${renderAgentRulesBlock('## My own rules\n')}\n`.replace('## My own rules', '## My own rules, edited'));
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.agentRules).toBeUndefined();
    expect(report.config?.notRecorded.flatMap((n) => n.fields)).toContain('agentRules.teamRules');
  });

  /** A workspace init set up whose CLAUDE.md block was then edited by hand; the edit and the
   * generated block are returned, and toolkit.config.json no longer records the two choices. */
  function editedAfterInit(): { tree: Tree; generated: string } {
    const tree = appTree();
    runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    const generated = tree.read('CLAUDE.md', 'utf-8') as string;
    tree.write('CLAUDE.md', generated.replace('## ', '## Our domain: coffee beans\n\n## '));
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    delete config.agentRules;
    delete config.aiHosts;
    tree.write('toolkit.config.json', JSON.stringify(config, null, 2));
    return { tree, generated };
  }

  it('says why, then the two ways to record them: keep the edit by matching the block first, or replace it', () => {
    const { tree } = editedAfterInit();
    const report = runInit(tree, {}, CLEAN);
    expect(report.config?.notRecorded).toEqual([
      {
        fields: ['agentRules.teamRules', 'aiHosts'],
        reason: 'the agent rules block in CLAUDE.md was edited by hand and kept',
        reruns: [
          { note: 'make the block match the generated one, then', rerun: 'add-agent-rules --teamRules --hosts=claude-code' },
          { note: 'or replace the block (your edits to it are lost)', rerun: 'add-agent-rules --teamRules --hosts=claude-code --overwriteBlock' },
        ],
      },
    ]);
    const lines = renderInitReport(report).split('\n');
    const header = lines.findIndex((line) => line.includes('not recorded: agentRules.teamRules, aiHosts'));
    expect(lines[header]).toBe('  not recorded: agentRules.teamRules, aiHosts — the agent rules block in CLAUDE.md was edited by hand and kept. Record them with:');
    expect(lines[header + 1]).toBe('    make the block match the generated one, then: npx nx g @clearlydev/nx-archweave:add-agent-rules --teamRules --hosts=claude-code');
    expect(lines[header + 2]).toBe('    or replace the block (your edits to it are lost): npx nx g @clearlydev/nx-archweave:add-agent-rules --teamRules --hosts=claude-code --overwriteBlock');
  });

  it.each([
    ['matching the block first', false],
    ['--overwriteBlock', true],
  ])('following the report (%s) records both choices', (_way, overwriteBlock) => {
    const { tree, generated } = editedAfterInit();
    if (!overwriteBlock) tree.write('CLAUDE.md', generated);
    runAddAgentRules(tree, { teamRules: true, hosts: ['claude-code'], ...(overwriteBlock ? { overwriteBlock: true } : {}) });
    const config = JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string);
    expect(config.agentRules).toEqual({ teamRules: true });
    expect(config.aiHosts).toEqual(['claude-code']);
    expect(tree.read('CLAUDE.md', 'utf-8')).toBe(generated);
  });
});

describe('initGenerator — review off, as create-nx-archweave now passes for quick-start and solo', () => {
  it.each(['quick-start', 'solo'] as const)('%s with review: false leaves no review artifact behind', (preset) => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('apps/web/project.json', JSON.stringify({ name: 'web', sourceRoot: 'apps/web/src', projectType: 'application' }));
    const report = runInit(tree, { preset, frontend: 'react-vite', review: false }, CLEAN);
    expect(section(report, 'review')?.enabled).toBe(false);
    const written = tree.listChanges().map((change) => change.path);
    expect(written.filter((path) => /code-review\.ya?ml$|dependabot\.ya?ml$/.test(path))).toEqual([]);
    const config = tree.exists('toolkit.config.json') ? JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string) : {};
    expect(config.review).toBeUndefined();
  });
});

describe('runInit — rerun on a workspace set up with review on by an earlier version', () => {
  // 0.4.x: quick-start with --review, and solo, whose default was review on.
  for (const preset of ['quick-start', 'solo'] as const) {
    it(`${preset}: a bare rerun leaves the review workflow, its config field, dependabot.yml and the PR template as they are, and says so`, () => {
      const tree = appTree();
      runInit(tree, { preset, frontend: 'react-vite', review: true }, CLEAN);
      const files = ['.github/workflows/claude-code-review.yml', '.github/dependabot.yml', 'toolkit.config.json', '.github/PULL_REQUEST_TEMPLATE.md'];
      const before = Object.fromEntries(files.map((path) => [path, tree.read(path, 'utf-8')]));
      expect(before['.github/workflows/claude-code-review.yml']).not.toBeNull();

      const report = runInit(tree, {}, CLEAN);

      expect(report.preset).toBe(preset);
      for (const path of files) expect(tree.read(path, 'utf-8')).toBe(before[path]);
      const review = section(report, 'review');
      expect(review).toMatchObject({ enabled: false, keptFiles: ['.github/workflows/claude-code-review.yml', 'toolkit.config.json (review field)'] });
      expect(renderInitReport(report)).toContain(
        'Kept as they are: .github/workflows/claude-code-review.yml, toolkit.config.json (review field). To update them, run add-review.',
      );
    });
  }

  it('--review on the rerun still updates the review setup', () => {
    const tree = appTree();
    runInit(tree, { preset: 'solo', frontend: 'react-vite', review: true }, CLEAN);
    const review = section(runInit(tree, { review: true }, CLEAN), 'review');
    expect(review?.enabled).toBe(true);
    if (review?.report?.kind !== 'review') throw new Error('expected review report');
    expect(review.report.report.workflowAction).toBe('unchanged');
  });
});

describe('runInit — the nx commands it prints follow the package manager, npx nx when unknown', () => {
  it('npx nx without a lockfile or a recorded package manager', () => {
    const tree = appTree();
    tree.write('CLAUDE.md', `${renderAgentRulesBlock('## My own rules\n')}\n`.replace('## My own rules', '## My own rules, edited'));
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite' }, CLEAN);
    expect(report.runNx).toBe('npx nx');
    expect(renderInitReport(report)).toContain('npx nx g @clearlydev/nx-archweave:add-agent-rules --overwriteBlock');
    expect(renderInitReport(report)).not.toContain('pnpm nx');
  });

  it("the known package manager's form otherwise", () => {
    const tree = appTree();
    tree.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n");
    expect(runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN).runNx).toBe('pnpm nx');
    expect(runInit(appTree(), { preset: 'solo', frontend: 'react-vite', packageManager: 'npm' }, CLEAN).runNx).toBe('npm exec nx --');
  });
});

describe('runInit — missing input stops with the message alone (no stack, so no "Pass --verbose" line)', () => {
  function thrown(run: () => unknown): Error {
    try {
      run();
    } catch (error) {
      return error as Error;
    }
    throw new Error('expected a throw');
  }

  it.each([
    ['no preset recorded', () => runInit(appTree(), {}, CLEAN), 'init: pass --preset='],
    ['no frontend recorded or found', () => runInit(createTreeWithEmptyWorkspace(), { preset: 'solo' }, CLEAN), 'init: pass --frontend='],
    ['frontend none without a backend', () => runInit(appTree(), { preset: 'solo', frontend: 'none' }, CLEAN), '--backend=express|nest'],
  ])('%s', (_case, run, message) => {
    const error = thrown(run);
    expect(error.message).toContain(message);
    expect(error.stack).toBe('');
  });
});

describe('runInit — --dependabot=false reaches add-review', () => {
  it("schema.json gives dependabot no default: nx g would otherwise pass true to add-review on every run", () => {
    const schema = JSON.parse(readFileSync(new URL('./schema.json', import.meta.url), 'utf-8'));
    expect(schema.properties.dependabot).toBeDefined();
    expect(schema.properties.dependabot).not.toHaveProperty('default');
  });

  const config = (tree: Tree) => JSON.parse(tree.read('toolkit.config.json', 'utf-8') as string) as { review: Record<string, unknown> };

  it('review on: the workflow without dependabot.yml, and review.dependabot recorded as false', () => {
    const tree = appTree();
    const report = runInit(tree, { preset: 'team', frontend: 'react-vite', dependabot: false }, CLEAN);
    expect(tree.exists('.github/workflows/claude-code-review.yml')).toBe(true);
    expect(tree.exists('.github/dependabot.yml')).toBe(false);
    expect(config(tree).review['dependabot']).toBe(false);
    expect(renderInitReport(report)).toContain('.github/dependabot.yml: not created — Dependabot updates are off (--dependabot=false)');
  });

  it('review off: nothing happens', () => {
    const tree = appTree();
    runInit(tree, { preset: 'solo', frontend: 'react-vite', dependabot: false }, CLEAN);
    expect(tree.exists('.github/dependabot.yml')).toBe(false);
    expect(config(tree)).not.toHaveProperty(["review", "dependabot"]);
  });
});
