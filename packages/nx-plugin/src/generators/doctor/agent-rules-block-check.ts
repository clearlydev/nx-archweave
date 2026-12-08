import type { Tree } from '@nx/devkit';
import { createDoctorCheck, type DoctorCheck } from '@nx-archweave/shared';
import { AGENT_RULES_BLOCK_START, rulesFilesFor } from '@nx-archweave/template-engine';
import { runAddAgentRules } from '../add-agent-rules/generator.ts';
import type { AgentRuleFileAction } from '../add-agent-rules/render.ts';
import { readToolkitConfig, resolveAiHostsOption } from '../shared/toolkit-config-file.ts';

const RULES_FILES = ['CLAUDE.md', 'AGENTS.md'] as const;
const STATE: Record<AgentRuleFileAction, string> = {
  unchanged: 'current',
  updated: 'out of date — add-agent-rules would rewrite the block',
  'user-modified': 'edited by hand — add-agent-rules keeps it',
  unrecognized: 'markers broken',
  appended: 'no nx-archweave block',
  created: 'missing',
};

/** Whether each rules file holds the block add-agent-rules would write now, told by add-agent-rules'
 * own comparison run as a dry run (nothing is written), and whether a file with the block is one no
 * host in aiHosts reads, which add-agent-rules then leaves alone. */
export function buildAgentRulesBlockCheck(tree: Tree): DoctorCheck {
  const base = { id: 'agent-rules-block', label: 'Agent rules block' } as const;
  const config = readToolkitConfig(tree);
  const hasBlock = (file: string) => (tree.read(file, 'utf-8') ?? '').includes(AGENT_RULES_BLOCK_START.slice(0, -4));
  const recorded = config !== null && ('aiHosts' in config || 'agentRules' in config);
  if (!recorded && !RULES_FILES.some(hasBlock)) {
    return createDoctorCheck({ ...base, status: 'pass', message: 'add-agent-rules has not run here — nothing to check', evidence: [] });
  }
  const read = rulesFilesFor(resolveAiHostsOption(undefined, config));
  const report = runAddAgentRules(tree, { dryRun: true });
  const evidence = report.files.map((file) => `${file.filePath}: ${STATE[file.action]}${file.action === 'unrecognized' && file.reason ? ` — ${file.reason}` : ''}`);
  const unread = RULES_FILES.filter((file) => !(read as readonly string[]).includes(file) && hasBlock(file));
  evidence.push(...unread.map((file) => `${file}: has an nx-archweave block, but no host in aiHosts reads it — add-agent-rules no longer updates it`));
  const actions = new Set(report.files.map((file) => file.action));
  if (unread.length === 0 && [...actions].every((action) => action === 'unchanged')) {
    return createDoctorCheck({ ...base, status: 'pass', message: 'every rules file holds the block add-agent-rules writes now', evidence });
  }
  const advice = [
    (actions.has('updated') || actions.has('appended') || actions.has('created')) && 'Run nx g @clearlydev/nx-archweave:add-agent-rules: it writes only its own block.',
    actions.has('user-modified') && 'add-agent-rules keeps an edited block; add-agent-rules --overwriteBlock replaces it with the generated one.',
    actions.has('unrecognized') && 'Fix the markers by hand (one start and one end marker), then run add-agent-rules.',
    unread.length > 0 && "Add the file's host to aiHosts (add-agent-rules --hosts=…), or remove the block.",
  ].filter((line): line is string => typeof line === 'string');
  return createDoctorCheck({
    ...base,
    status: 'warning',
    message: evidence.filter((line) => !line.endsWith(': current')).join('; '),
    evidence,
    suggestedAction: advice.join(' '),
  });
}
