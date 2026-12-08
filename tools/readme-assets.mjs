// Writes the README's workspace picture, docs/assets/workspace-{light,dark}.svg, from one
// template. The picture shows a workspace create-nx-archweave made (Next.js + NestJS, after
// add-openapi and one slice per FSD layer); the README's folder tree lists the same workspace,
// so change both together. Run: node tools/readme-assets.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'assets');

// GitHub's own light and dark palettes: blue for an allowed import, red for a reported one,
// grey for what add-openapi adds.
const THEMES = {
  light: { bg: '#ffffff', panel: '#f6f8fa', stroke: '#d0d7de', text: '#1f2328', muted: '#59636e', ok: '#0969da', no: '#cf222e' },
  dark: { bg: '#0d1117', panel: '#151b23', stroke: '#3d444d', text: '#e6edf3', muted: '#9198a1', ok: '#4493f8', no: '#f85149' },
};

const SANS = "font-family='-apple-system, BlinkMacSystemFont, &quot;Segoe UI&quot;, Helvetica, Arial, sans-serif'";
const MONO = "font-family='ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'";

export function workspaceSvg(t) {
  const W = 1000;
  const H = 656;
  const o = [];
  const a = (line) => o.push(line);

  const box = (x, y, w, h, title, sub) => {
    a(`<rect x='${x}' y='${y}' width='${w}' height='${h}' rx='10' fill='${t.panel}' stroke='${t.stroke}' stroke-width='1.5'/>`);
    a(`<text x='${x + 18}' y='${y + 30}' ${MONO} font-size='17' font-weight='600' fill='${t.text}'>${title}</text>`);
    a(`<text x='${x + 18}' y='${y + 52}' ${SANS} font-size='14' fill='${t.muted}'>${sub}</text>`);
  };
  const chip = (x, y, w, label, note = '') => {
    a(`<rect x='${x}' y='${y}' width='${w}' height='34' rx='6' fill='${t.bg}' stroke='${t.stroke}' stroke-width='1.2'/>`);
    a(`<text x='${x + 12}' y='${y + 22}' ${MONO} font-size='14.5' fill='${t.text}'>${label}</text>`);
    if (note) a(`<text x='${x + w - 12}' y='${y + 22}' ${SANS} font-size='12.5' fill='${t.muted}' text-anchor='end'>${note}</text>`);
  };
  const text = (x, y, s, { size = 14, col = t.text, anchor = 'start', mono = false } = {}) =>
    a(`<text x='${x}' y='${y}' ${mono ? MONO : SANS} font-size='${size}' font-weight='400' fill='${col}' text-anchor='${anchor}'>${s}</text>`);
  const colorOf = { ok: t.ok, no: t.no, mu: t.muted };
  const arrow = (d, kind, { both = false, dash = false } = {}) =>
    a(
      `<path d='${d}' stroke='${colorOf[kind]}' stroke-width='2.2' fill='none' marker-end='url(#h-${kind})'` +
        `${both ? ` marker-start='url(#h-${kind})'` : ''}${dash ? " stroke-dasharray='6 5'" : ''}/>`,
    );
  const line = (x1, y1, x2, y2, kind, options) => arrow(`M${x1} ${y1} L${x2} ${y2}`, kind, options);
  const cross = (x, y) => {
    a(`<circle cx='${x}' cy='${y}' r='11' fill='${t.bg}' stroke='${t.no}' stroke-width='2'/>`);
    a(`<path d='M${x - 5} ${y - 5} L${x + 5} ${y + 5} M${x + 5} ${y - 5} L${x - 5} ${y + 5}' stroke='${t.no}' stroke-width='2.2'/>`);
  };

  a(`<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}' viewBox='0 0 ${W} ${H}' role='img' aria-labelledby='t d'>`);
  a("<title id='t'>A workspace made by create-nx-archweave</title>");
  a(
    "<desc id='d'>A Next.js app with FSD layers, a NestJS app and a shared-types library. Imports go down the FSD layers and from both apps to shared-types. " +
      "Importing the other app's code is a lint error, or a type-check and build failure when imported by package name alone.</desc>",
  );
  a('<defs>');
  for (const [name, col] of [['ok', t.ok], ['no', t.no], ['mu', t.muted]]) {
    a(`<marker id='h-${name}' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path d='M0 0 L10 5 L0 10 z' fill='${col}'/></marker>`);
  }
  a('</defs>');
  a(`<rect width='${W}' height='${H}' fill='${t.bg}'/>`);

  // apps/web and its FSD layers, top to bottom
  box(24, 24, 400, 512, 'apps/web', 'Next.js · scope:frontend');
  const layers = [['app/', 'Next.js router'], ['_pages/home', ''], ['widgets/header', ''], ['features/greet', ''], ['entities/user', ''], ['shared/', 'ui · api · proxy']];
  layers.forEach(([name, note], i) => chip(44, 84 + i * 52, 250, name, note));
  line(322, 104, 322, 372, 'ok');
  text(322, 94, 'down', { size: 13.5, col: t.ok, anchor: 'middle' });
  line(386, 372, 386, 104, 'no');
  cross(386, 228);
  text(386, 94, 'up', { size: 13.5, col: t.no, anchor: 'middle' });
  text(44, 430, 'down: allowed', { col: t.ok });
  text(44, 452, 'up: reported by archweave/fsd-boundaries,', { col: t.no });
  text(44, 472, 'a warning in quick-start, an error in team', { col: t.no });
  text(44, 504, 'FSD layer folders appear as the slice', { size: 13, col: t.muted });
  text(44, 522, 'generators add slices', { size: 13, col: t.muted });

  // apps/api
  box(584, 24, 392, 170, 'apps/api', 'NestJS · scope:backend');
  chip(604, 84, 352, 'src/app/', 'controller · module · service');
  chip(604, 130, 352, 'src/openapi.ts', 'add-openapi');

  // Between the apps: lint reports a relative or deep import; an import by package name alone
  // passes lint, and the type check and the build fail on it.
  line(436, 110, 572, 110, 'no', { both: true });
  cross(504, 110);
  const between = [[150, 'relative or deep path:'], [168, 'lint error'], [200, 'package name only:'], [218, 'type check and'], [236, 'build fail']];
  for (const [y, s] of between) text(504, y, s, { size: 13.5, col: t.no, anchor: 'middle' });

  // libs/shared-types
  box(584, 290, 392, 214, 'libs/shared-types', 'scope:shared · both apps import it');
  chip(604, 350, 352, 'src/lib/api-types.ts', 'your shared types');
  chip(604, 396, 352, 'src/generated.ts', 'add-openapi');
  chip(604, 442, 352, 'openapi/api.json', 'add-openapi');

  // Both apps import shared-types.
  line(424, 318, 580, 318, 'ok');
  text(502, 306, 'allowed', { size: 13.5, col: t.ok, anchor: 'middle' });
  line(780, 196, 780, 286, 'ok');
  text(792, 246, 'allowed', { size: 13.5, col: t.ok });

  // add-openapi: the api writes the document; the types and the web client come from it.
  arrow('M956 147 L990 147 L990 459 L960 459', 'mu', { dash: true });
  arrow('M602 459 L500 459 L500 400 L200 400 L200 383', 'mu', { dash: true });
  text(24, 558, 'Dashed: add-openapi (optional). The api writes an OpenAPI document; the shared types and the web client are generated from it.', { size: 13, col: t.muted });

  // Root files
  a(`<rect x='24' y='574' width='952' height='64' rx='10' fill='${t.panel}' stroke='${t.stroke}' stroke-width='1.5'/>`);
  const rootFiles = [[44, 'CLAUDE.md', 'agent rules block'], [354, 'eslint.config.mjs', 'frontend/backend boundary rules'], [684, 'toolkit.config.json', 'what create chose; generators read it']];
  for (const [x, name, note] of rootFiles) {
    text(x, 599, name, { size: 14.5, mono: true });
    text(x, 620, note, { size: 13, col: t.muted });
  }
  a('</svg>');
  return o.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  for (const [name, theme] of Object.entries(THEMES)) {
    const file = join(OUT, `workspace-${name}.svg`);
    writeFileSync(file, workspaceSvg(theme));
    console.log(file);
  }
}
