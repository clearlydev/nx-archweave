#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, realpathSync } from 'node:fs';
import { REVIEW_WORKFLOW_CONTRACT, runVerdictGate, VERDICT_MARKER, type ReviewLocale, type ReviewMaxRounds } from '@nx-archweave/template-engine';

export type BinExec = (command: string, args: string[], stdin?: string) => { status: number | null; stdout: string };

const realExec: BinExec = (command, args, stdin) => {
  const result = spawnSync(command, args, { encoding: 'utf-8', input: stdin });
  return { status: result.status ?? null, stdout: result.stdout ?? '' };
};

/** Appends to the file GitHub Actions reads step outputs from. */
export type OutputWriter = (path: string, text: string) => void;

const realWriteOutput: OutputWriter = (path, text) => appendFileSync(path, text);

/** `ARCHWEAVE_VERDICT_OUTPUT=github-output` hands the verdict comment to a later job instead
 * of posting it: the job that runs this bin then needs no write token. Unset (every workflow
 * generated before the mode existed), the bin posts the comment itself and exits 1 on BLOCK. */
function outputModePath(env: Record<string, string | undefined>): string | undefined {
  return env['ARCHWEAVE_VERDICT_OUTPUT'] === 'github-output' && env['GITHUB_OUTPUT'] ? env['GITHUB_OUTPUT'] : undefined;
}

/** Step outputs in GitHub's heredoc form; the delimiter is random, so no line of the comment can
 * end the value early. */
/** Why the review check fails: an AI BLOCK, no summary from this run, one nobody can read, more
 * than one summary from this run, or a summary from an account that isn't the review account. */
type BlockReason = 'block' | 'no-summary' | 'unreadable' | 'several-summaries' | 'review-account';

/** The accounts whose comments count as review rounds: the Claude GitHub App for `claude`, and
 * the workflow's own token for the providers whose summary is posted with it. A workflow names
 * its provider's account in ARCHWEAVE_REVIEW_AUTHOR (comma-separated when there are several);
 * one generated before that keeps both. */
const DEFAULT_REVIEW_AUTHORS = ['claude[bot]', 'github-actions[bot]'];

function reviewAuthors(env: Record<string, string | undefined>): string[] {
  const named = (env['ARCHWEAVE_REVIEW_AUTHOR'] ?? '')
    .split(',')
    .map((login) => login.trim())
    .filter((login) => login !== '');
  return named.length > 0 ? named : DEFAULT_REVIEW_AUTHORS;
}

function renderStepOutputs(commentBody: string, previousId: number | undefined, blocked: boolean, reason?: BlockReason): string {
  let delimiter: string;
  do delimiter = `ARCHWEAVE_${randomBytes(8).toString('hex')}`;
  while (commentBody.split('\n').includes(delimiter));
  return [
    `comment-body<<${delimiter}`,
    commentBody,
    delimiter,
    `previous-comment-id=${previousId ?? ''}`,
    `blocked=${blocked}`,
    `block-reason=${blocked ? (reason ?? '') : ''}`,
    '',
  ].join('\n');
}

/** Output mode fails closed when the comments cannot be read: the job reads them with a
 * read-only token, and a check that judged nothing must not pass a BLOCK as green. The default
 * mode (workflows generated before output mode) keeps its green skip. */
const UNREAD_COMMENTS_ERROR =
  '::error title=Review verdict not computed::Could not read PR comments, so the verdict could not be computed. ' +
  'Re-run the failed jobs to retry. If it fails again, check that the review job has pull-requests: read.';

/** Output mode fails closed on an environment the workflow should always set: without the
 * repository, the PR number or a valid round limit nothing is judged, and green would pass an
 * unjudged commit. The default mode keeps its green skip. */
const MISCONFIGURED_ERROR =
  '::error title=Review verdict not computed::The verdict gate is missing GITHUB_REPOSITORY or ARCHWEAVE_PR_NUMBER, ' +
  'or ARCHWEAVE_MAX_ROUNDS is not a whole number from 1, so no verdict was computed. ' +
  'Regenerate the workflow with add-review --onConflict=overwrite if it was edited by hand.';

/** A workflow generated for another release of the plugin: the env it passes may not mean what
 * this bin reads, so nothing is judged. */
function contractMismatchError(contract: string): string {
  const shown = /^\d{1,4}$/.test(contract) ? contract : 'unknown';
  return (
    `::error title=Review verdict not computed::This review workflow was generated for another nx-archweave release (workflow contract ${shown}; this release reads ${REVIEW_WORKFLOW_CONTRACT}), so no verdict was computed. ` +
    'Install the @clearlydev/nx-archweave version the workflow was generated with, or regenerate the workflow with add-review --onConflict=overwrite.'
  );
}

/** Every adapter-level failure is a warning + exit 0 in the default mode. In output mode the
 * review job runs this bin only after the AI review ran in the same workflow run (the secret is
 * set, rounds remain, and the round gate's watermark arrived), so a green check there means this
 * commit was reviewed in this run and isn't a BLOCK: a BLOCK, no summary from this run, an
 * unreadable summary and unreadable comments all travel as `blocked=true` (or exit 1), and the
 * workflow's next step fails the job. */
export function runReviewVerdictBin(
  env: Record<string, string | undefined>,
  exec: BinExec,
  writeOutput: OutputWriter = realWriteOutput,
): { exitCode: number; logs: string[] } {
  const logs: string[] = [];
  const repo = env['GITHUB_REPOSITORY'];
  const pr = env['ARCHWEAVE_PR_NUMBER'];
  const maxRounds = Number(env['ARCHWEAVE_MAX_ROUNDS']);
  const locale: ReviewLocale = env['ARCHWEAVE_LOCALE'] === 'ko' ? 'ko' : 'en';
  const outputPath = outputModePath(env);
  // A workflow names the contract it was generated for; one generated before the number existed
  // names none and keeps the behavior it was written against.
  const contract = env['ARCHWEAVE_WORKFLOW_CONTRACT'];
  if (contract !== undefined && contract !== String(REVIEW_WORKFLOW_CONTRACT)) {
    return { exitCode: 1, logs: [contractMismatchError(contract)] };
  }
  if (!repo || !pr || !Number.isInteger(maxRounds) || maxRounds < 1) {
    if (outputPath !== undefined) return { exitCode: 1, logs: [MISCONFIGURED_ERROR] };
    logs.push('verdict gate: required environment missing or malformed — skipping (check stays green).');
    return { exitCode: 0, logs };
  }
  // Both optional, so a workflow rendered before them still runs (unbound, as it was): the round
  // gate's watermark binds the judged round to this run, the head SHA is named in the comment.
  const watermark = env['ARCHWEAVE_ROUND_AFTER_ID'];
  const roundAfterId = watermark !== undefined && /^\d+$/.test(watermark) ? Number(watermark) : undefined;
  const sha = env['ARCHWEAVE_HEAD_SHA'];
  const headSha = sha !== undefined && /^[0-9a-f]{7,40}$/i.test(sha) ? sha : undefined;
  const fetched = exec('gh', ['api', `repos/${repo}/issues/${pr}/comments`, '--paginate']);
  const pages = fetched.status === 0 ? splitConcatenatedJson(fetched.stdout) : null;
  if (pages === null) {
    if (outputPath !== undefined) return { exitCode: 1, logs: [UNREAD_COMMENTS_ERROR] };
    logs.push(
      fetched.status !== 0
        ? 'verdict gate: could not fetch PR comments via gh — skipping (check stays green).'
        : 'verdict gate: unexpected gh output — skipping (check stays green).',
    );
    return { exitCode: 0, logs };
  }
  // Only Bot-authored comments count: the review rounds are posted by the
  // provider's app/bot, and a human comment echoing the markers must not be
  // able to spoof the gate into APPROVE.
  const comments = pages
    .flatMap((page) => (Array.isArray(page) ? page : []))
    .filter(
      (c): c is { body: string; user: { type: string; login?: unknown }; id?: number } =>
        c !== null &&
        typeof c === 'object' &&
        typeof (c as { body?: unknown }).body === 'string' &&
        (c as { user?: { type?: unknown } }).user?.type === 'Bot',
    )
    .map((c) => ({ body: c.body, id: typeof c.id === 'number' ? c.id : undefined, author: typeof c.user.login === 'string' ? c.user.login : '' }));
  // Rounds count only from the review's own account, and one from another bot account that would
  // count for this commit fails the check with that reason; the verdict comment is found among
  // every bot comment, since the workflow's token posts it whichever provider reviewed.
  const reviewRan = outputPath !== undefined && roundAfterId !== undefined;
  const result = runVerdictGate({
    comments,
    reviewAuthors: reviewAuthors(env),
    maxRounds: maxRounds as ReviewMaxRounds,
    locale,
    roundAfterId,
    headSha,
    reviewRan,
  });
  if (result.kind === 'no-review') {
    logs.push('verdict gate: no review rounds found on this PR — nothing to judge.');
    return { exitCode: 0, logs };
  }
  // One verdict comment per PR, edited every round: the newest earlier one is updated, and a
  // new one is posted only when there is none or the edit is refused (e.g. another app's).
  const previous = [...comments].reverse().find((c) => c.body.includes(VERDICT_MARKER) && c.id !== undefined);
  const failedReview =
    result.kind === 'no-summary' ||
    result.kind === 'several-summaries' ||
    result.kind === 'review-account' ||
    (result.kind === 'unparseable' && result.failClosed);
  const settled = !failedReview && (result.kind === 'no-round' || result.kind === 'unparseable');
  const blocked = failedReview || (result.kind === 'verdict' && result.exitCode !== 0);
  if (outputPath !== undefined) {
    const reason: BlockReason =
      result.kind === 'no-summary'
        ? 'no-summary'
        : result.kind === 'several-summaries'
          ? 'several-summaries'
          : result.kind === 'review-account'
            ? 'review-account'
            : result.kind === 'unparseable'
            ? 'unreadable'
            : 'block';
    writeOutput(outputPath, renderStepOutputs(result.commentBody, previous?.id, blocked, reason));
  } else {
    const payload = JSON.stringify({ body: result.commentBody });
    const updated =
      previous !== undefined &&
      exec('gh', ['api', '-X', 'PATCH', `repos/${repo}/issues/comments/${previous.id}`, '--input', '-'], payload).status === 0;
    if (!updated) {
      const post = exec('gh', ['api', '-X', 'POST', `repos/${repo}/issues/${pr}/comments`, '--input', '-'], payload);
      if (post.status !== 0) logs.push('verdict gate: could not post the verdict comment (continuing).');
    }
  }
  if (failedReview) {
    logs.push(
      result.kind === 'no-summary'
        ? '::error title=AI review posted no summary::The AI review ran but posted no summary for this commit, so there is no verdict. Review the PR manually, or re-run all jobs.'
        : result.kind === 'several-summaries'
          ? '::error title=Several AI review summaries::The AI review posted more than one summary for this commit, so there is no single verdict. Review the PR manually, or re-run all jobs.'
          : result.kind === 'review-account'
            ? '::error title=AI review summary from another account::The AI review summary for this commit was not posted by the review account, so there is no verdict. Regenerate the review workflow with add-review --onConflict=overwrite, or set ARCHWEAVE_REVIEW_AUTHOR in the workflow to the account the review posts as.'
            : '::error title=AI review summary unreadable::The AI review summary has no readable findings block, so there is no verdict. Review the PR manually, or re-run all jobs.',
    );
    // The default mode has no later step to fail the job, so a summary from another account fails
    // it here: a workflow generated before the account was checked kept judging such a summary,
    // which may have blocked.
    return { exitCode: outputPath === undefined && result.kind === 'review-account' ? 1 : 0, logs };
  }
  if (settled) {
    logs.push(
      result.kind === 'no-round'
        ? 'verdict gate: this run posted no review round for the current commit — earlier rounds are not judged again; check stays green.'
        : 'verdict gate: review output was not machine-readable — human review requested, check stays green.',
    );
    return { exitCode: 0, logs };
  }
  if (result.kind !== 'verdict') return { exitCode: 0, logs };
  logs.push(`verdict gate: ${result.verdict}`);
  return { exitCode: outputPath === undefined ? result.exitCode : 0, logs };
}

/** gh api --paginate emits each page's JSON back-to-back ("[...][...]") —
 * raw JSON.parse throws on page two, which would silently green-skip the gate
 * on any PR past 100 comments. This splits top-level JSON
 * values with a string-aware depth scan and parses each. */
function splitConcatenatedJson(stdout: string): unknown[] | null {
  const text = stdout.trim();
  if (text === '') return [];
  const values: unknown[] = [];
  let depth = 0;
  let start = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          values.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          return null;
        }
        start = i + 1;
      }
    }
  }
  if (depth !== 0 || text.slice(start).trim() !== '') return null;
  return values;
}

/* The thin entrypoint: everything above is exercised by tests through an
 * injected exec; this guard only fires when invoked as the installed bin. */
let invokedAsBin: boolean;
try {
  // npm/yarn expose the bin as a symlink named after the command, so argv[1]
  // must be realpath'd before comparing.
  invokedAsBin = process.argv[1] !== undefined && realpathSync(process.argv[1]).endsWith('review-verdict.js');
} catch {
  invokedAsBin = false;
}
if (invokedAsBin) {
  const { exitCode, logs } = runReviewVerdictBin(process.env, realExec);
  for (const line of logs) console.log(line);
  process.exit(exitCode);
}
