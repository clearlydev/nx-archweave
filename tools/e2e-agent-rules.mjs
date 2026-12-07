// e2e-create's check of an agent-rules file (CLAUDE.md): our marked block is there once, whole
// and in order. Nx's own "nx configuration" block may or may not be next to it — whether Nx
// writes one depends on the Nx release that sets up the AI files — so it is only reported.

const START = '<!-- nx-archweave:agent-rules start hash=';
const START_MARKER = /<!-- nx-archweave:agent-rules start hash=[0-9a-f]{12} -->/g;
const END = '<!-- nx-archweave:agent-rules end -->';
const NX_START = '<!-- nx configuration start-->';

export function checkAgentRulesFile(text) {
  const starts = [...text.matchAll(START_MARKER)];
  const ends = text.split(END).length - 1;
  const problems = [];
  if (starts.length === 0) problems.push(`no "${START}" marker`);
  if (ends === 0) problems.push(`no "${END}" marker`);
  if (starts.length > 1) problems.push(`the start marker appears ${starts.length} times`);
  if (ends > 1) problems.push(`the end marker appears ${ends} times`);
  if (problems.length === 0) {
    const start = starts[0].index;
    const end = text.indexOf(END);
    if (end < start) problems.push('the end marker comes before the start marker');
    else if (text.slice(start + starts[0][0].length, end).trim() === '') problems.push('the block is empty');
  }
  return { problems, nxBlock: text.includes(NX_START) };
}
