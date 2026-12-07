import { spawnSync } from 'node:child_process';
import { composeAgentRules, type ComposeAgentRulesInput } from './compose-agent-rules.ts';
import { applyAgentRulesBlock } from './marker-block.ts';

// Workspaces format Markdown with Prettier (nx format, an editor, a migration that formats what it
// touched). A file add-agent-rules writes must come out of Prettier byte for byte, or the block
// reads differently and its paragraphs can end up inside a list.

/** Prettier's Markdown formatting of each text, in a node process of its own: Prettier 3 loads its
 * plugins with a dynamic import, which jest's module sandbox refuses. */
function formatMarkdown(texts: string[]): string[] {
  const script =
    "const p = await import('prettier'); let s = ''; for await (const c of process.stdin) s += c;" +
    " const out = []; for (const t of JSON.parse(s)) out.push(await p.format(t, { parser: 'markdown' })); process.stdout.write(JSON.stringify(out));";
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { input: JSON.stringify(texts), encoding: 'utf-8' });
  if (result.status !== 0) throw new Error(`prettier failed: ${result.stderr}`);
  return JSON.parse(result.stdout) as string[];
}

// The text around our block is already in Prettier's shape, so any change is in our block.
const NX_BLOCK = '<!-- nx configuration start-->\n\n# General Guidelines for working with Nx\n\n- Use nx.\n\n<!-- nx configuration end-->\n';
const AROUND = `${NX_BLOCK}\n# Our team\n\nRelease on Fridays.\n`;
const TAGS = { frontend: 'scope:frontend', backend: 'scope:backend', shared: 'scope:shared' };
const NOTES = { sliceGroups: true, sharedPublicApi: 'component' as const, testFiles: true };

type Input = Omit<ComposeAgentRulesInput, 'files'>;
const combinations: [string, Input][] = [];
for (const locale of ['en', 'ko'] as const) {
  for (const teamRules of [false, true]) {
    for (const fsd of ['off', 'on', 'on with notes'] as const) {
      for (const boundaries of [false, true]) {
        combinations.push([
          `${locale}, teamRules ${teamRules}, FSD ${fsd}, boundaries ${boundaries}`,
          {
            locale,
            teamRules,
            fsdStructure: fsd !== 'off',
            ...(fsd === 'on with notes' ? { fsdPolicy: NOTES } : {}),
            ...(boundaries ? { moduleBoundaries: TAGS } : {}),
          },
        ]);
      }
    }
  }
}

describe('agent-rules files through Prettier', () => {
  it.each(combinations)('%s: Prettier changes nothing, alone or with text around the block', (_name, input) => {
    const [{ content }] = composeAgentRules({ files: ['CLAUDE.md'], ...input });
    const texts = [null, AROUND].map((existing) => {
      const outcome = applyAgentRulesBlock(existing, content);
      if (!('text' in outcome)) throw new Error(`unexpected ${outcome.kind}`);
      return outcome.text;
    });
    expect(formatMarkdown(texts)).toEqual(texts);
  });
});
