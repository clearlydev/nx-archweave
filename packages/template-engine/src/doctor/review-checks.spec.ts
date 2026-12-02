import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildReviewChecks } from './review-checks.ts';
import { REVIEW_PROVIDERS } from '../review/provider.ts';

/** The fixtures, copied so the three that hold "the workflow add-review writes today" get it
 * rendered now: their pins come from pinned-actions.yml and change with each Dependabot update. */
const FIXTURES = mkdtempSync(join(tmpdir(), 'review-fixtures-'));
cpSync(join(__dirname, '../../../../tools/fixtures/doctor'), FIXTURES, { recursive: true });
for (const [dir, file, packageManager] of [
  ['review-config-matches-workflow', 'claude-code-review.yml', 'pnpm'],
  ['review-gemini-matches-workflow', 'gemini-code-review.yml', 'pnpm'],
  ['review-npm-matches-workflow', 'claude-code-review.yml', 'npm'],
] as const) {
  const { review } = JSON.parse(readFileSync(join(FIXTURES, dir, 'toolkit.config.json'), 'utf-8'));
  const yaml = REVIEW_PROVIDERS[review.provider as keyof typeof REVIEW_PROVIDERS].buildWorkflowYaml({
    mode: review.mode,
    locale: review.locale,
    maxRounds: review.maxRounds,
    packageManager,
  });
  mkdirSync(join(FIXTURES, dir, '.github/workflows'), { recursive: true });
  writeFileSync(join(FIXTURES, dir, '.github/workflows', file), yaml);
}
afterAll(() => rmSync(FIXTURES, { recursive: true, force: true }));

function checkFor(root: string, id: string) {
  return buildReviewChecks(root).find((c) => c.id === id);
}

/** A copy of a fixture whose workflow is checked out the way Git for Windows does by default
 * (core.autocrlf=true): CRLF line endings. `edit` changes the LF text before conversion. */
function crlfWorkflowCopy(fixture: string, edit: (lf: string) => string = (lf) => lf): string {
  const root = mkdtempSync(join(tmpdir(), 'review-crlf-'));
  cpSync(join(FIXTURES, fixture), root, { recursive: true });
  const workflow = join(root, '.github/workflows/claude-code-review.yml');
  writeFileSync(workflow, edit(readFileSync(workflow, 'utf8')).replace(/\n/g, '\r\n'));
  return root;
}

describe('buildReviewChecks', () => {
  describe('review-workflow-present', () => {
    it('is not-applicable when the main workflow is absent and config makes no claim', () => {
      const check = checkFor(join(FIXTURES, 'review-nothing-installed'), 'review-workflow-present');
      expect(check?.status).toBe('not-applicable');
    });

    it('is a pass (informational) when the main workflow file exists', () => {
      const check = checkFor(join(FIXTURES, 'review-config-matches-workflow'), 'review-workflow-present');
      expect(check?.status).toBe('pass');
      expect(check?.evidence).toContain('.github/workflows/claude-code-review.yml');
    });

    it('warns when absent but toolkit.config.json declares review.enabled: true', () => {
      const check = checkFor(join(FIXTURES, 'review-config-claims-enabled-but-missing'), 'review-workflow-present');
      expect(check?.status).toBe('warning');
      expect(check?.message).toMatch(/review\.enabled: true/);
    });

    it('resolves the gemini workflow path when toolkit.config.json declares review.provider: gemini', () => {
      const check = checkFor(join(FIXTURES, 'review-gemini-matches-workflow'), 'review-workflow-present');
      expect(check?.status).toBe('pass');
      expect(check?.evidence).toContain('.github/workflows/gemini-code-review.yml');
    });
  });

  describe('review-alt-file-coexistence', () => {
    it('is not-applicable when the alternate file does not exist', () => {
      const check = checkFor(join(FIXTURES, 'review-nothing-installed'), 'review-alt-file-coexistence');
      expect(check?.status).toBe('not-applicable');
    });

    it('warns with a manual-swap suggestedAction when both the main and alternate files exist', () => {
      const check = checkFor(join(FIXTURES, 'review-alt-coexists'), 'review-alt-file-coexistence');
      expect(check?.status).toBe('warning');
      expect(check?.evidence).toEqual([
        '.github/workflows/claude-code-review.yml',
        '.github/workflows/claude-code-review.archweave.yml',
      ]);
      expect(check?.suggestedAction).toMatch(/manually swap/);
    });

    it('warns about an orphaned alternate file when the main file is absent', () => {
      const check = checkFor(join(FIXTURES, 'review-alt-orphaned'), 'review-alt-file-coexistence');
      expect(check?.status).toBe('warning');
      expect(check?.message).toMatch(/orphaned/);
    });
  });

  describe('review-config-consistency', () => {
    it('is not-applicable when the main workflow is absent', () => {
      const check = checkFor(join(FIXTURES, 'review-nothing-installed'), 'review-config-consistency');
      expect(check?.status).toBe('not-applicable');
    });

    it('is not-applicable when the main workflow is present but config has no review field', () => {
      const check = checkFor(join(FIXTURES, 'review-alt-coexists'), 'review-config-consistency');
      expect(check?.status).toBe('not-applicable');
    });

    it('passes when the installed workflow exactly matches what the config options would generate', () => {
      const check = checkFor(join(FIXTURES, 'review-config-matches-workflow'), 'review-config-consistency');
      expect(check?.status).toBe('pass');
    });

    it('passes when the matching workflow was checked out with CRLF line endings', () => {
      const root = crlfWorkflowCopy('review-config-matches-workflow');
      try {
        expect(checkFor(root, 'review-config-consistency')?.status).toBe('pass');
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });

    it('still warns on a real drift in a CRLF workflow, as drift and not as an earlier version', () => {
      const root = crlfWorkflowCopy('review-config-matches-workflow', (lf) => lf.replace('name: Claude Code Review', 'name: Claude Code Review (edited)'));
      try {
        const check = checkFor(root, 'review-config-consistency');
        expect(check?.status).toBe('warning');
        expect(check?.message).toMatch(/differs/);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });

    it('warns on drift when the installed workflow no longer matches the config options', () => {
      const check = checkFor(join(FIXTURES, 'review-config-drift'), 'review-config-consistency');
      expect(check?.status).toBe('warning');
      expect(check?.message).toMatch(/differs/);
    });

    it('names a workflow generated by an earlier version and how to regenerate it', () => {
      const check = checkFor(join(FIXTURES, 'review-workflow-earlier-version'), 'review-config-consistency');
      expect(check?.status).toBe('warning');
      expect(check?.message).toMatch(/earlier nx-archweave version/);
      expect(check?.message).toMatch(/installs dependencies in the job that holds the provider secret/);
      expect(check?.suggestedAction).toMatch(/add-review --onConflict=overwrite/);
    });

    it('warns when the review field has an unrecognized shape', () => {
      const check = checkFor(join(FIXTURES, 'review-config-invalid-review-shape'), 'review-config-consistency');
      expect(check?.status).toBe('warning');
      expect(check?.message).toMatch(/unrecognized shape/);
    });

    it('errors when toolkit.config.json is not valid JSON (unusable config, same severity as nx-version)', () => {
      const check = checkFor(join(FIXTURES, 'review-config-unparseable-json'), 'review-config-consistency');
      expect(check?.status).toBe('error');
      expect(check?.message).toMatch(/could not be parsed/);
      expect(check?.suggestedAction).toMatch(/before running add-review/);
    });

    it('passes for an npm workspace whose workflow was rendered with npm install steps', () => {
      const check = checkFor(join(FIXTURES, 'review-npm-matches-workflow'), 'review-config-consistency');
      expect(check?.status).toBe('pass');
    });

    it('passes for a gemini-configured workspace whose installed gemini-code-review.yml matches the config', () => {
      const check = checkFor(join(FIXTURES, 'review-gemini-matches-workflow'), 'review-config-consistency');
      expect(check?.status).toBe('pass');
      expect(check?.evidence).toContain('.github/workflows/gemini-code-review.yml');
    });
  });

  describe('review-workflow-no-verdict', () => {
    it('warns about a workflow that passes a commit without an AI verdict green, and says how to preview the current one', () => {
      const check = checkFor(join(FIXTURES, 'review-workflow-earlier-version'), 'review-workflow-no-verdict');
      expect(check?.status).toBe('warning');
      expect(check?.message).toMatch(/before nx-archweave 0\.4\.0/);
      expect(check?.message).toContain('without the verdict tool');
      expect(check?.evidence).toEqual(['.github/workflows/claude-code-review.yml']);
      expect(check?.suggestedAction).toContain('nx g @clearlydev/nx-archweave:add-review --onConflict=overwrite --dryRun');
    });

    it.each(['review-config-matches-workflow', 'review-npm-matches-workflow', 'review-gemini-matches-workflow'])('passes for a current workflow (%s)', (fixture) => {
      expect(checkFor(join(FIXTURES, fixture), 'review-workflow-no-verdict')?.status).toBe('pass');
    });

    it('warns about a workflow that fails the round limit but still passes a workspace without the verdict tool', () => {
      const root = mkdtempSync(join(tmpdir(), 'no-verdict-'));
      try {
        const workflows = join(root, '.github/workflows');
        mkdirSync(workflows, { recursive: true });
        const current = readFileSync(join(FIXTURES, 'review-config-matches-workflow/.github/workflows/claude-code-review.yml'), 'utf-8');
        const edited = current.replace(/^\s*echo "block-reason=tool-missing"\n/m, '');
        expect(edited).not.toBe(current);
        writeFileSync(join(workflows, 'claude-code-review.yml'), edited);
        const check = checkFor(root, 'review-workflow-no-verdict');
        expect(check?.status).toBe('warning');
        expect(check?.evidence).toEqual(['.github/workflows/claude-code-review.yml']);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });

    it('is not-applicable without an nx-archweave review workflow', () => {
      expect(checkFor(join(FIXTURES, 'review-nothing-installed'), 'review-workflow-no-verdict')?.status).toBe('not-applicable');
    });
  });

  describe('review-workflow-contract', () => {
    const withWorkflow = (text: string, check: (root: string) => void) => {
      const root = mkdtempSync(join(tmpdir(), 'contract-'));
      try {
        mkdirSync(join(root, '.github/workflows'), { recursive: true });
        writeFileSync(join(root, '.github/workflows/claude-code-review.yml'), text);
        check(root);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    };
    const current = () => readFileSync(join(FIXTURES, 'review-config-matches-workflow/.github/workflows/claude-code-review.yml'), 'utf-8');

    it.each(['review-config-matches-workflow', 'review-npm-matches-workflow', 'review-gemini-matches-workflow'])('passes for a current workflow (%s)', (fixture) => {
      expect(checkFor(join(FIXTURES, fixture), 'review-workflow-contract')?.status).toBe('pass');
    });

    it('warns about a workflow generated before the contract existed, and says how to preview the current one', () => {
      const check = checkFor(join(FIXTURES, 'review-workflow-earlier-version'), 'review-workflow-contract');
      expect(check?.status).toBe('warning');
      expect(check?.message).toContain('earlier nx-archweave release');
      expect(check?.suggestedAction).toContain('add-review --onConflict=overwrite --dryRun');
    });

    it('warns about a workflow that references actions by version tag and has no contract', () => {
      const tagged = current()
        .replace(/^\s*ARCHWEAVE_WORKFLOW_CONTRACT: .*\n/m, '')
        .replace(/(uses: [\w.-]+\/[\w.-]+)@[0-9a-f]{40} # (v\d+)[.\d]*/g, '$1@$2');
      expect(tagged).toContain('anthropics/claude-code-action@v1');
      withWorkflow(tagged, (root) => expect(checkFor(root, 'review-workflow-contract')?.status).toBe('warning'));
    });

    it('warns about a workflow from a newer release, pointing at an upgrade', () => {
      const newer = current().replace("ARCHWEAVE_WORKFLOW_CONTRACT: '3'", "ARCHWEAVE_WORKFLOW_CONTRACT: '99'");
      withWorkflow(newer, (root) => {
        const check = checkFor(root, 'review-workflow-contract');
        expect(check?.status).toBe('warning');
        expect(check?.suggestedAction).toContain('Upgrade @clearlydev/nx-archweave');
      });
    });

    it('is not-applicable without an nx-archweave review workflow', () => {
      expect(checkFor(join(FIXTURES, 'review-nothing-installed'), 'review-workflow-contract')?.status).toBe('not-applicable');
    });
  });

  describe('review-workflow-fail-open', () => {
    it('errors on a workflow generated before 0.2.2, whose verdict step has no fail-closed output mode', () => {
      const check = checkFor(join(FIXTURES, 'review-workflow-earlier-version'), 'review-workflow-fail-open');
      expect(check?.status).toBe('error');
      expect(check?.message).toMatch(/^fail-open workflow/);
      expect(check?.evidence).toEqual(['.github/workflows/claude-code-review.yml']);
      expect(check?.suggestedAction).toMatch(/add-review --onConflict=overwrite/);
    });

    it.each(['review-config-matches-workflow', 'review-npm-matches-workflow', 'review-gemini-matches-workflow'])('passes for a current workflow (%s)', (fixture) => {
      expect(checkFor(join(FIXTURES, fixture), 'review-workflow-fail-open')?.status).toBe('pass');
    });

    it('also catches an earlier alternate-filename copy next to a current workflow', () => {
      const root = mkdtempSync(join(tmpdir(), 'fail-open-'));
      try {
        const workflows = join(root, '.github/workflows');
        mkdirSync(workflows, { recursive: true });
        copyFileSync(join(FIXTURES, 'review-config-matches-workflow/.github/workflows/claude-code-review.yml'), join(workflows, 'claude-code-review.yml'));
        copyFileSync(join(FIXTURES, 'review-workflow-earlier-version/.github/workflows/claude-code-review.yml'), join(workflows, 'claude-code-review.archweave.yml'));
        const check = checkFor(root, 'review-workflow-fail-open');
        expect(check?.status).toBe('error');
        expect(check?.evidence).toEqual(['.github/workflows/claude-code-review.archweave.yml']);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });

    it('is not-applicable without an nx-archweave review workflow', () => {
      expect(checkFor(join(FIXTURES, 'review-nothing-installed'), 'review-workflow-fail-open')?.status).toBe('not-applicable');
    });
  });

  it('never includes secret values in evidence or message', () => {
    const checks = buildReviewChecks(join(FIXTURES, 'review-config-matches-workflow'));
    const serialized = JSON.stringify(checks);
    expect(serialized).not.toMatch(/CLAUDE_CODE_OAUTH_TOKEN=/);
  });
});
