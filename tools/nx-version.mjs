// Exact Nx versions as the npm registry gives them for a dist-tag: `x.y.z`, optionally with a
// prerelease part (`24.2.0-beta.2`, `24.2.0-canary.20261204-2074541`). No ranges, no tags, no
// build metadata.

const NX_VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export function isNxVersion(value) {
  return typeof value === 'string' && NX_VERSION.test(value);
}

function parse(version) {
  const match = typeof version === 'string' ? NX_VERSION.exec(version) : null;
  if (match === null) throw new Error(`not an exact Nx version: ${JSON.stringify(version)}`);
  return { core: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] === undefined ? [] : match[4].split('.') };
}

/** Semver precedence: -1, 0 or 1. A prerelease sorts below its release; prerelease identifiers
 * compare numerically when both are numbers, a number below a word, words by ASCII order, and a
 * shorter list below a longer one it starts. */
export function compareNxVersions(a, b) {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] < y.core[i] ? -1 : 1;
  if (x.pre.length === 0 || y.pre.length === 0) return x.pre.length === y.pre.length ? 0 : x.pre.length === 0 ? 1 : -1;
  for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) < Number(q) ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return x.pre.length === y.pre.length ? 0 : x.pre.length < y.pre.length ? -1 : 1;
}
