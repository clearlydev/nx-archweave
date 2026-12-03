import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLI_VERSION, renderUsage, renderVersion } from './render-usage.ts';

describe('renderUsage', () => {
  it('documents the name positional, every flag, and the currently installed generators', () => {
    const usage = renderUsage();

    expect(usage).toContain('Usage: create-nx-archweave <name> [options]');
    expect(usage).toContain('--preset <quick-start|team>');
    expect(usage).toContain('--frontend <react-vite|next|none>');
    expect(usage).toContain('--backend <express|nest|none>');
    expect(usage).toContain('--locale <ko|en>');
    expect(usage).toContain('--review, --no-review              Force AI PR review (beta) on/off (default off; quick-start asks y/N; team: on)');
    expect(usage).toContain('--plugin-source <spec>');
    expect(usage).toContain('--package-manager <name>           npm, pnpm, yarn or bun');
    expect(usage).toContain('--ai-hosts <list>                  AI coding tools, comma-separated: claude-code, codex, cursor, gemini-cli');
    expect(usage).toContain('--plugins <list|none>              Optional plugins for the picked AI hosts, comma-separated: ponytail (Claude Code)');
    expect(usage).toContain('(never asked: none unless you pass it; add one later with install-integration)');
    expect(usage).not.toContain('asked if omitted, for hosts installed here');
    expect(usage).toContain('--help');
    expect(usage).toContain('--version');
    expect(usage).toContain('--tailwind, --no-tailwind          Add Tailwind CSS v4 to the app (React + Vite or Next.js; asked y/N if omitted; without a terminal: off)');
    expect(usage).toContain('--storybook, --no-storybook        Add Storybook to the app, with an example story (React + Vite or Next.js; asked y/N if omitted; without a terminal: off)');
  });

  it("lists the plugin's generators as generators.json does, in its order", () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '../../nx-plugin/generators.json'), 'utf-8')) as { generators: Record<string, unknown> };
    expect(renderUsage()).toContain(`  ${Object.keys(manifest.generators).join(', ')}`);
  });
});

describe('renderVersion', () => {
  it('returns the CLI_VERSION constant', () => {
    expect(renderVersion()).toBe(CLI_VERSION);
  });

  it('CLI_VERSION matches package.json, so the caret-pinned plugin install follows a release bump', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf-8')) as { version: string };
    expect(CLI_VERSION).toBe(pkg.version);
  });
});

it('nowhere user-facing calls pnpm the default package manager (npm and pnpm are equals)', () => {
  const repo = join(__dirname, '../../..');
  const docs = ['README.md', 'README.ko-KR.md', 'packages/create-nx-archweave/README.md', 'packages/nx-plugin/README.md']
    .concat(readdirSync(join(repo, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`))
    .concat(readdirSync(join(repo, 'docs/ko-KR')).map((f) => `docs/ko-KR/${f}`));
  const texts = [renderUsage(), ...docs.map((file) => readFileSync(join(repo, file), 'utf-8'))];
  for (const text of texts) {
    expect(text).not.toMatch(/default: pnpm|pnpm \(default\)|pnpm\(기본\)|기본: pnpm|`--package-manager` \| `pnpm` \|/);
  }
});
