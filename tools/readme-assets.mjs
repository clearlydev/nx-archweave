// Writes the README's workspace picture from one template, in English (workspace-{light,dark}.svg)
// and Korean (workspace-ko-{light,dark}.svg) under docs/assets. The picture shows a workspace
// create-nx-archweave made (Next.js + NestJS, after add-openapi and one slice per FSD layer); the
// README's folder tree lists the same workspace, so change both together.
// Run: node tools/readme-assets.mjs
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

const MONO = "font-family='ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'";

// Only the explanations are translated. Paths, file names, scope tags, the rule name and the
// generator and preset names stay as the code spells them.
const LANGUAGES = {
  en: {
    suffix: '',
    sans: "font-family='-apple-system, BlinkMacSystemFont, &quot;Segoe UI&quot;, Helvetica, Arial, sans-serif'",
    title: 'A workspace made by create-nx-archweave',
    desc:
      'A Next.js app with FSD layers, a NestJS app and a shared-types library both apps use. Imports go down the FSD layers and from both apps to shared-types. ' +
      "Importing the other app's code by a relative path is a lint error; by a deep import or the package name alone, it fails the type check and the build.",
    router: 'Next.js router',
    upNote: ['importing a higher layer:', 'flagged by archweave/fsd-boundaries', '(warning in quick-start, error in team)'],
    layerFolders: ['FSD layer folders appear when you add slices'],
    between: [['relative path:', 'lint error'], ['deep import or', 'package name alone:', 'fails type check', 'and build']],
    sharedSub: 'scope:shared · both apps import it',
    yourTypes: 'your shared types',
    legend: ['allowed import', 'flagged import', 'add-openapi (optional)'],
    rootNotes: ['the same agent rules block in both', 'frontend/backend boundary rules', 'your create choices, read by generators'],
  },
  ko: {
    suffix: '-ko',
    sans: "font-family='-apple-system, BlinkMacSystemFont, &quot;Apple SD Gothic Neo&quot;, &quot;Noto Sans KR&quot;, &quot;Malgun Gothic&quot;, &quot;Segoe UI&quot;, sans-serif'",
    title: 'create-nx-archweave가 만든 워크스페이스',
    desc:
      'FSD 레이어가 있는 Next.js 앱, NestJS 앱, 두 앱이 함께 쓰는 shared-types 라이브러리. import는 FSD 레이어 아래로, 그리고 두 앱에서 shared-types로 가요. ' +
      '다른 앱의 코드를 상대 경로로 import하면 린트 에러이고, 패키지 내부 파일이나 패키지 이름만으로 import하면 타입 검사와 빌드가 실패해요.',
    router: 'Next.js 라우터',
    upNote: ['위 레이어를 import하면', 'archweave/fsd-boundaries가 알려요', '(quick-start는 경고, team은 에러)'],
    layerFolders: ['FSD 레이어 폴더는 슬라이스를 추가할 때 생겨요'],
    between: [['상대 경로로', 'import: 린트 에러'], ['패키지 내부 파일이나', '패키지 이름만으로', 'import: 타입 검사·빌드 실패']],
    sharedSub: 'scope:shared · 두 앱이 함께 써요',
    yourTypes: '직접 작성하는 공유 타입',
    legend: ['허용되는 import', '경고·에러가 나는 import', 'add-openapi(선택)'],
    rootNotes: ['두 파일에 같은 에이전트 규칙 블록', '프론트엔드/백엔드 경계 규칙', 'create에서 고른 설정(제너레이터가 참고해요)'],
  },
};

// A rough advance width for laying out the legend: CJK characters are about one em wide, the rest
// about 0.55 em in the sans stacks above.
function textWidth(s, size) {
  let w = 0;
  for (const ch of s) w += /[\u3131-\uD7A3]/.test(ch) ? size : size * 0.55;
  return w;
}

export function workspaceSvg(t, L = LANGUAGES.en) {
  const W = 1000;
  const H = 656;
  const SANS = L.sans;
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
  a(`<title id='t'>${L.title}</title>`);
  a(`<desc id='d'>${L.desc}</desc>`);
  a('<defs>');
  for (const [name, col] of [['ok', t.ok], ['no', t.no], ['mu', t.muted]]) {
    a(`<marker id='h-${name}' viewBox='0 0 10 10' refX='9' refY='5' markerWidth='7' markerHeight='7' orient='auto-start-reverse'><path d='M0 0 L10 5 L0 10 z' fill='${col}'/></marker>`);
  }
  a('</defs>');
  a(`<rect width='${W}' height='${H}' fill='${t.bg}'/>`);

  // apps/web and its FSD layers, top to bottom
  box(24, 24, 386, 512, 'apps/web', 'Next.js · scope:frontend');
  const layers = [['app/', L.router], ['_pages/home', ''], ['widgets/header', ''], ['features/greet', ''], ['entities/user', ''], ['shared/', 'ui · api · proxy']];
  layers.forEach(([name, note], i) => chip(44, 84 + i * 52, 250, name, note));
  // Blue goes down the layers; red goes up and is reported.
  line(322, 92, 322, 372, 'ok');
  line(386, 372, 386, 92, 'no');
  cross(386, 228);
  L.upNote.forEach((s, i) => text(44, 436 + i * 20, s, { col: t.no }));
  // The muted note follows the red one, however many lines the language needs.
  const folderY = 436 + (L.upNote.length - 1) * 20 + 32;
  L.layerFolders.forEach((s, i) => text(44, folderY + i * 18, s, { size: 13, col: t.muted }));

  // apps/api
  box(584, 24, 392, 170, 'apps/api', 'NestJS · scope:backend');
  chip(604, 84, 352, 'src/app/', 'controller · module · service');
  chip(604, 130, 352, 'src/openapi.ts', 'add-openapi');

  // Between the apps: lint reports a relative import; a deep import or an import by package name
  // alone passes lint, and the type check and the build fail on it.
  line(422, 110, 572, 110, 'no', { both: true });
  cross(497, 110);
  // Two groups of lines (lint, then type check and build), stacked under the arrow.
  let betweenY = 146;
  for (const group of L.between) {
    for (const s of group) {
      text(497, betweenY, s, { size: 13.5, col: t.no, anchor: 'middle' });
      betweenY += 18;
    }
    betweenY += 14;
  }

  // libs/shared-types
  box(584, 290, 392, 214, 'libs/shared-types', L.sharedSub);
  chip(604, 350, 352, 'src/lib/api-types.ts', L.yourTypes);
  chip(604, 396, 352, 'src/generated.ts', 'add-openapi');
  chip(604, 442, 352, 'openapi/api.json', 'add-openapi');

  // Both apps import shared-types.
  line(410, 318, 580, 318, 'ok');
  line(780, 196, 780, 286, 'ok');

  // add-openapi: the api writes the document; the types and the web client come from it.
  arrow('M956 147 L990 147 L990 459 L960 459', 'mu', { dash: true });
  arrow('M602 459 L500 459 L500 400 L200 400 L200 383', 'mu', { dash: true });
  // Legend: what each kind of arrow means.
  let x = 44;
  for (const [kind, label, dash] of [['ok', L.legend[0], false], ['no', L.legend[1], false], ['mu', L.legend[2], true]]) {
    line(x, 554, x + 30, 554, kind, { dash });
    text(x + 40, 559, label, { size: 13, col: kind === 'mu' ? t.muted : colorOf[kind] });
    x += 40 + Math.ceil(textWidth(label, 13)) + 28;
  }

  // Root files
  a(`<rect x='24' y='574' width='952' height='64' rx='10' fill='${t.panel}' stroke='${t.stroke}' stroke-width='1.5'/>`);
  // Three equal columns, each centred.
  ['AGENTS.md · CLAUDE.md', 'eslint.config.mjs', 'toolkit.config.json'].forEach((name, i) => {
    const x = Math.round(24 + (952 / 6) * (2 * i + 1));
    text(x, 599, name, { size: 14.5, mono: true, anchor: 'middle' });
    text(x, 620, L.rootNotes[i], { size: 13, col: t.muted, anchor: 'middle' });
  });
  a('</svg>');
  return o.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  for (const lang of Object.values(LANGUAGES)) {
    for (const [name, theme] of Object.entries(THEMES)) {
      const file = join(OUT, `workspace${lang.suffix}-${name}.svg`);
      writeFileSync(file, workspaceSvg(theme, lang));
      console.log(file);
    }
  }
}
