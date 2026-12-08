import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { runAddAgentRules } from '../add-agent-rules/generator.ts';
import { buildAgentRulesBlockCheck } from './agent-rules-block-check.ts';
import { runInit } from '../init/generator.ts';

const changes = (tree: Tree) => new Map(tree.listChanges().map((change) => [change.path, change.content?.toString('utf-8')]));
const config = (tree: Tree) => JSON.parse(tree.read('toolkit.config.json', 'utf-8') ?? '{}');
const writeConfig = (tree: Tree, value: Record<string, unknown>) => tree.write('toolkit.config.json', `${JSON.stringify(value, null, 2)}\n`);

/** CLAUDE.md as add-agent-rules writes it, with aiHosts recorded. */
function withRules(hosts: ('claude-code' | 'codex')[] = ['claude-code']): Tree {
  const tree = createTreeWithEmptyWorkspace();
  runAddAgentRules(tree, { hosts });
  return tree;
}

describe('doctor — the agent rules block', () => {
  it('passes, with nothing to check, where add-agent-rules never ran', () => {
    const check = buildAgentRulesBlockCheck(createTreeWithEmptyWorkspace());
    expect([check.id, check.status, check.message]).toEqual(['agent-rules-block', 'pass', 'add-agent-rules has not run here — nothing to check']);
  });

  it('passes when every file holds the block add-agent-rules would write now', () => {
    const check = buildAgentRulesBlockCheck(withRules());
    expect([check.status, check.evidence]).toEqual(['pass', ['CLAUDE.md: current']]);
  });

  it.each([
    ['a setting changed since the block was written', (tree: Tree) => writeConfig(tree, { ...config(tree), locale: 'ko' }), 'CLAUDE.md: out of date — add-agent-rules would rewrite the block'],
    ['a line edited inside the block', (tree: Tree) => tree.write('CLAUDE.md', (tree.read('CLAUDE.md', 'utf-8') ?? '').replace('## ', '## Edited ')), 'CLAUDE.md: edited by hand — add-agent-rules keeps it'],
    ['the end marker gone', (tree: Tree) => tree.write('CLAUDE.md', (tree.read('CLAUDE.md', 'utf-8') ?? '').replace('<!-- nx-archweave:agent-rules end -->', '')), 'CLAUDE.md: markers broken — expected one'],
    ['the block removed', (tree: Tree) => tree.write('CLAUDE.md', '# Notes\n'), 'CLAUDE.md: no nx-archweave block'],
    ['the file deleted', (tree: Tree) => tree.delete('CLAUDE.md'), 'CLAUDE.md: missing'],
  ])('warns, writing nothing, with %s', (_, change, said) => {
    const tree = withRules();
    change(tree);
    const before = changes(tree);
    const check = buildAgentRulesBlockCheck(tree);
    expect([check.status, check.evidence.some((line) => line.startsWith(said)), changes(tree)]).toEqual(['warning', true, before]);
    expect(check.suggestedAction).toContain('add-agent-rules');
    // the human report prints the message, not the evidence
    expect(check.message).toContain(said);
  });

  it('warns about a file aiHosts names that is missing, and one with a block no recorded host reads', () => {
    const both = withRules(['claude-code', 'codex']);
    both.delete('AGENTS.md');
    expect(buildAgentRulesBlockCheck(both).evidence).toEqual(['CLAUDE.md: current', 'AGENTS.md: missing']);
    const extra = withRules(['claude-code', 'codex']);
    writeConfig(extra, { ...config(extra), aiHosts: ['claude-code'] });
    const check = buildAgentRulesBlockCheck(extra);
    expect([check.status, check.evidence]).toEqual(['warning', ['CLAUDE.md: current', 'AGENTS.md: has an nx-archweave block, but no host in aiHosts reads it — add-agent-rules no longer updates it']]);
  });

  it('a hand-written CLAUDE.md with no block and nothing recorded is not checked', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('CLAUDE.md', '# Our notes\n');
    expect(buildAgentRulesBlockCheck(tree).status).toBe('pass');
  });
});

// e2e's doctor gate wants "safe" on a workspace create has just set up: the block init writes must
// be the one a bare add-agent-rules run writes
describe('doctor — the agent rules block right after init', () => {
  const CLEAN = { workingTreeChanges: () => [] };
  function initTree(): Tree {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('package.json', `${JSON.stringify({ name: 'my-app', private: true }, null, 2)}\n`);
    tree.write('tsconfig.base.json', `${JSON.stringify({ compilerOptions: { paths: {} } }, null, 2)}\n`);
    tree.write('apps/web/project.json', `${JSON.stringify({ name: 'web', projectType: 'application', sourceRoot: 'apps/web/src', tags: [] }, null, 2)}\n`);
    tree.write('apps/web/vite.config.mts', "import react from '@vitejs/plugin-react';\nexport default { plugins: [react()] };\n");
    tree.write('apps/api/project.json', `${JSON.stringify({ name: 'api', projectType: 'application', tags: [] }, null, 2)}\n`);
    tree.write('apps/api/src/main.ts', "import { NestFactory } from '@nestjs/core';\n");
    return tree;
  }
  it.each([
    [{ preset: 'quick-start', frontend: 'react-vite', backend: 'none' }],
    [{ preset: 'solo', frontend: 'react-vite', backend: 'nest' }],
    [{ preset: 'team', frontend: 'react-vite', backend: 'nest', review: true, reviewProvider: 'claude' }],
    [{ preset: 'team', frontend: 'react-vite', backend: 'express', locale: 'ko', aiHosts: ['claude-code', 'codex'] }],
    [{ preset: 'solo', frontend: 'next', backend: 'nest', steiger: true }],
  ] as const)('%j → pass', (options) => {
    const tree = initTree();
    runInit(tree, { ...options, applyEslint: true } as Parameters<typeof runInit>[1], CLEAN);
    const check = buildAgentRulesBlockCheck(tree);
    expect([check.status, check.evidence]).toEqual(['pass', check.evidence.filter((line) => line.endsWith(': current'))]);
  });
});
