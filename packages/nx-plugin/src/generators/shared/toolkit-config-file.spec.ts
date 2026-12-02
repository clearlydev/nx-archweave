import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import {
  detectIndent,
  readToolkitConfig,
  readToolkitConfigFile,
  recordedToolProjects,
  recordToolProject,
  resolveFrontendOption,
  resolveInitFrontend,
  resolveLocaleOption,
  TOOLKIT_CONFIG_PATH,
} from './toolkit-config-file.ts';

describe('detectIndent', () => {
  it('returns the first indentation unit found: spaces, tabs, or the two-space default', () => {
    expect(detectIndent('{\n    "a": 1\n}\n')).toBe('    ');
    expect(detectIndent('{\n\t"a": 1\n}\n')).toBe('\t');
    expect(detectIndent('{"a":1}')).toBe('  ');
    expect(detectIndent('')).toBe('  ');
  });
});

describe('readToolkitConfigFile / readToolkitConfig', () => {
  it('absent file: raw and parsed are null', () => {
    const tree = createTreeWithEmptyWorkspace();
    expect(readToolkitConfigFile(tree)).toEqual({ raw: null, parsed: null });
    expect(readToolkitConfig(tree)).toBeNull();
  });

  it('a JSON object: raw text kept verbatim, parsed object returned', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, '{\n  "locale": "ko"\n}\n');
    expect(readToolkitConfigFile(tree)).toEqual({ raw: '{\n  "locale": "ko"\n}\n', parsed: { locale: 'ko' } });
    expect(readToolkitConfig(tree)).toEqual({ locale: 'ko' });
  });

  it.each([
    ['unparseable', '{ not json'],
    ['an array', '[1]'],
    ['null', 'null'],
  ])('%s: raw is kept (so a writer can refuse to touch it) but parsed is null', (_label, content) => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, content);
    expect(readToolkitConfigFile(tree)).toEqual({ raw: content, parsed: null });
    expect(readToolkitConfig(tree)).toBeNull();
  });
});

describe('resolveLocaleOption', () => {
  it('option > config locale > en, and ignores anything that is not ko/en', () => {
    expect(resolveLocaleOption('ko', { locale: 'en' })).toBe('ko');
    expect(resolveLocaleOption(undefined, { locale: 'ko' })).toBe('ko');
    expect(resolveLocaleOption(undefined, { locale: 'fr' })).toBe('en');
    expect(resolveLocaleOption(undefined, null)).toBe('en');
  });
});

/** The error a call throws. Nx adds "Pass --verbose to see the stacktrace." under an error that
 * has a stack, so an error about the user's input carries none. */
function thrown(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected a throw');
}

describe('missing-input errors carry no stack, so Nx prints only the message', () => {
  it.each([
    ['a generator with no frontend recorded', () => resolveFrontendOption(undefined, null, 'page'), 'page: pass --frontend='],
    ['a generator in a backend-only workspace', () => resolveFrontendOption(undefined, { frontend: 'none' }, 'page'), 'page: this is a backend-only workspace'],
    ['init with no frontend recorded', () => resolveInitFrontend(undefined, null), 'init: pass --frontend='],
  ])('%s', (_case, run, message) => {
    const error = thrown(run);
    expect(error.message).toContain(message);
    expect(error.stack).toBe('');
  });
});

describe("storybook.tailwind — the library Storybooks that load Tailwind", () => {
  const config = (tree: ReturnType<typeof createTreeWithEmptyWorkspace>) => tree.read(TOOLKIT_CONFIG_PATH, 'utf-8');

  it('records next to storybook.projects, keeping it', () => {
    const tree = createTreeWithEmptyWorkspace();
    expect(recordToolProject(tree, 'storybook', '@a/ui', true)).toBe('created');
    expect(recordToolProject(tree, 'storybook', '@a/ui', true, 'tailwind')).toBe('updated');
    expect(JSON.parse(config(tree) ?? 'null')).toEqual({ storybook: { projects: ['@a/ui'], tailwind: ['@a/ui'] } });
    expect(recordedToolProjects(readToolkitConfig(tree), 'storybook', 'tailwind')).toEqual(['@a/ui']);
    expect(recordedToolProjects(readToolkitConfig(tree), 'storybook')).toEqual(['@a/ui']);
  });

  it('a new file, and no duplicates', () => {
    const tree = createTreeWithEmptyWorkspace();
    expect(recordToolProject(tree, 'storybook', '@a/ui', true, 'tailwind')).toBe('created');
    expect(recordToolProject(tree, 'storybook', '@a/ui', true, 'tailwind')).toBe('unchanged');
    expect(recordToolProject(tree, 'storybook', '@a/kit', true, 'tailwind')).toBe('updated');
    expect(JSON.parse(config(tree) ?? 'null')).toEqual({ storybook: { tailwind: ['@a/ui', '@a/kit'] } });
  });

  it('a config that is not an object is never rewritten', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, '[]\n');
    expect(recordToolProject(tree, 'storybook', '@a/ui', true, 'tailwind')).toBe('unrecognized');
    expect(config(tree)).toBe('[]\n');
  });
});

describe('recordToolProject / recordedToolProjects', () => {
  const config = (tree: ReturnType<typeof createTreeWithEmptyWorkspace>) => tree.read(TOOLKIT_CONFIG_PATH, 'utf-8');

  it('records the first project', () => {
    const tree = createTreeWithEmptyWorkspace();
    expect(recordToolProject(tree, 'tailwind', '@a/web', true)).toBe('created');
    expect(JSON.parse(config(tree) ?? 'null')).toEqual({ tailwind: { projects: ['@a/web'] } });
  });

  it('appends without duplicates, in order', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, '{\n  "preset": "solo"\n}\n');
    expect(recordToolProject(tree, 'tailwind', '@a/web', true)).toBe('updated');
    expect(recordToolProject(tree, 'tailwind', '@a/web', true)).toBe('unchanged');
    expect(recordToolProject(tree, 'tailwind', '@a/admin', true)).toBe('updated');
    expect(recordedToolProjects(readToolkitConfig(tree), 'tailwind')).toEqual(['@a/web', '@a/admin']);
    expect(recordedToolProjects(readToolkitConfig(tree), 'storybook')).toEqual([]);
  });

  it('keeps other keys and the indent', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, '{\n\t"preset": "solo",\n\t"storybook": { "projects": ["@a/web"] }\n}\n');
    recordToolProject(tree, 'tailwind', '@a/web', true);
    const raw = config(tree) ?? '';
    expect(raw).toContain('\t"preset": "solo"');
    expect(JSON.parse(raw)).toEqual({ preset: 'solo', storybook: { projects: ['@a/web'] }, tailwind: { projects: ['@a/web'] } });
  });

  it('unrecognized config is never rewritten', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, '[]\n');
    expect(recordToolProject(tree, 'tailwind', '@a/web', true)).toBe('unrecognized');
    expect(config(tree)).toBe('[]\n');
  });

  it('write=false writes nothing but reports the same outcome', () => {
    const tree = createTreeWithEmptyWorkspace();
    expect(recordToolProject(tree, 'tailwind', '@a/web', false)).toBe('created');
    expect(tree.exists(TOOLKIT_CONFIG_PATH)).toBe(false);
  });

  it('a section that is not an object becomes the project list', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, '{ "tailwind": true }\n');
    expect(recordToolProject(tree, 'tailwind', '@a/web', true)).toBe('updated');
    expect(JSON.parse(config(tree) ?? 'null')).toEqual({ tailwind: { projects: ['@a/web'] } });
  });

  it('keeps the other fields of an existing section, with or without a project list', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write(TOOLKIT_CONFIG_PATH, '{ "tailwind": { "note": "kept" }, "storybook": { "projects": ["@a/web"], "note": "kept" } }\n');
    recordToolProject(tree, 'tailwind', '@a/web', true);
    recordToolProject(tree, 'storybook', '@a/admin', true);
    expect(JSON.parse(config(tree) ?? 'null')).toEqual({
      tailwind: { note: 'kept', projects: ['@a/web'] },
      storybook: { projects: ['@a/web', '@a/admin'], note: 'kept' },
    });
  });

  it('reads only string entries', () => {
    expect(recordedToolProjects({ tailwind: { projects: ['@a/web', 3, null] } }, 'tailwind')).toEqual(['@a/web']);
    expect(recordedToolProjects({ tailwind: true }, 'tailwind')).toEqual([]);
    expect(recordedToolProjects(null, 'tailwind')).toEqual([]);
  });
});
