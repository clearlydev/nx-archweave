import { buildFsdEslintEntry, buildFsdEslintImportLine, buildFsdEslintSnippet, buildFsdLayerGuide, FSD_ESLINT_MODULE } from './fsd-eslint.ts';

describe('fsd eslint text', () => {
  it('the import line names the module doctor and the applier recognise', () => {
    expect(buildFsdEslintImportLine()).toContain(FSD_ESLINT_MODULE);
    expect(buildFsdEslintImportLine()).toMatch(/^import \{ fsdBoundaries \} from '.*';$/);
  });

  it('the entry carries the severity, anchors paths to the config file and names the source root', () => {
    expect(buildFsdEslintEntry('warn')).toBe("...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src' }),");
    expect(buildFsdEslintEntry('error', '.')).toBe("...fsdBoundaries({ severity: 'error', cwd: import.meta.dirname, root: '.' }),");
  });

  it('the snippet carries the source root it was built for', () => {
    expect(buildFsdEslintSnippet({ severity: 'error', locale: 'en', root: '.' })).toContain(buildFsdEslintEntry('error', '.'));
  });

  it('the snippet is the import plus the entry with paste instructions, in both locales', () => {
    for (const locale of ['en', 'ko'] as const) {
      const snippet = buildFsdEslintSnippet({ severity: 'error', locale });
      expect(snippet).toContain(buildFsdEslintImportLine());
      expect(snippet).toContain(buildFsdEslintEntry('error'));
      expect(snippet).toContain('eslint.config.mjs');
    }
    expect(buildFsdEslintSnippet({ severity: 'error', locale: 'ko' })).not.toBe(buildFsdEslintSnippet({ severity: 'error', locale: 'en' }));
  });
});

describe('buildFsdLayerGuide', () => {
  it('lists each layer directory under the source root and points at the slice generators', () => {
    const guide = buildFsdLayerGuide({
      layers: ['pages', 'features', 'entities', 'shared'],
      directories: ['_pages', 'features', 'entities', 'shared'],
      sourceRoot: 'apps/web/src',
      locale: 'en',
    });
    expect(guide).toContain('apps/web/src/_pages');
    expect(guide).toContain('apps/web/src/shared');
    expect(guide).toContain('nx g @clearlydev/nx-archweave:feature');
    expect(guide).toContain('archweave/fsd-boundaries');
    expect(guide).not.toContain('index.ts: created');
  });

  // steiger's segments-by-purpose rejects app/providers.tsx and app/providers/ (measured on 0.10.0)
  it('describes the app layer without suggesting a providers segment', () => {
    const input = { layers: ['app'], directories: ['app'], sourceRoot: 'src' };
    expect(buildFsdLayerGuide({ ...input, locale: 'en' })).toContain(
      '  src/app  composition root: routing, global styles, app-wide setup — files named for what they do (query-provider.tsx, not providers/); the framework entry point lives here\n',
    );
    expect(buildFsdLayerGuide({ ...input, locale: 'ko' })).toContain(
      '  src/app  조합 루트: 라우팅, 전역 스타일, 앱 전체 설정 — 파일 이름은 하는 일로 (providers/가 아니라 query-provider.tsx). 프레임워크 진입점이 여기 있음\n',
    );
  });

  it('is localised', () => {
    const input = { layers: ['shared'], directories: ['shared'], sourceRoot: 'src' } as const;
    expect(buildFsdLayerGuide({ ...input, layers: ['shared'], directories: ['shared'], locale: 'ko' })).toContain('세그먼트');
    expect(buildFsdLayerGuide({ ...input, layers: ['shared'], directories: ['shared'], locale: 'en' })).toContain('segments');
  });
});
