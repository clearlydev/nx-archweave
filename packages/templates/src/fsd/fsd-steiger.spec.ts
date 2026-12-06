import { buildFsdCheckTarget, buildSteigerConfig, FSD_CHECK_TARGET, outdatedSteigerLine, STEIGER_CONFIG_FILE, STEIGER_DEPENDENCIES } from './fsd-steiger.ts';

describe('steiger assets', () => {
  it('pins the two measured packages and names the config file and target', () => {
    // steiger 0.10 (zod 4) replaces 0.7, whose zod 3 falls under GHSA-mrhx-c7xc-m3w5; the plugin stays on 0.8
    expect(STEIGER_DEPENDENCIES).toEqual({ steiger: '^0.10.0', '@feature-sliced/steiger-plugin': '^0.8.0' });
    expect(STEIGER_CONFIG_FILE).toBe('steiger.config.mjs');
    expect(FSD_CHECK_TARGET).toBe('fsd-check');
    expect(buildFsdCheckTarget()).toEqual({ command: 'steiger src', options: { cwd: '{projectRoot}' } });
  });

  it('the config is the recommended set with insignificant-slice downgraded; Next.js also turns the _pages typo rule off', () => {
    const vite = buildSteigerConfig({ renamedLayerDirs: [], locale: 'en' });
    expect(vite).toContain("import fsd from '@feature-sliced/steiger-plugin';");
    expect(vite).toContain('...fsd.configs.recommended,');
    expect(vite).toContain("'fsd/insignificant-slice': 'warn',");
    expect(vite).not.toContain('typo-in-layer-name');
    const next = buildSteigerConfig({ renamedLayerDirs: ['_app', '_pages'], locale: 'ko' });
    expect(next).toContain("'fsd/typo-in-layer-name': 'off',");
    expect(next).toContain('_app, _pages');
    expect(next).toContain('방금 생성한 슬라이스');
  });
});

describe('buildSteigerConfig — renamed layer directories', () => {
  it('says the typo rule is off because steiger 0.10 still reads a renamed layer as a typo', () => {
    expect(buildSteigerConfig({ renamedLayerDirs: ['_pages'], locale: 'en' })).toContain('steiger 0.10 still reads them as typos');
    expect(buildSteigerConfig({ renamedLayerDirs: ['_pages'], locale: 'ko' })).toContain('steiger 0.10은 아직 오타로 봅니다');
    expect(buildSteigerConfig({ renamedLayerDirs: ['_pages'], locale: 'en' })).not.toContain('steiger 0.7');
  });

  it('any framework that renames a layer (Expo Router: _app) turns the typo rule off; none renamed keeps it', () => {
    expect(buildSteigerConfig({ renamedLayerDirs: ['_app'], locale: 'en' })).toContain("'fsd/typo-in-layer-name': 'off',");
    expect(buildSteigerConfig({ renamedLayerDirs: [], locale: 'ko' })).not.toContain('typo-in-layer-name');
  });
});

describe('outdatedSteigerLine', () => {
  it('names the version found, the range add-fsd-lite sets up, why, and the command that raises it', () => {
    expect(outdatedSteigerLine('0.7.0', 'pnpm add -D -w steiger@^0.10.0')).toBe(
      'steiger 0.7.0 is older than add-fsd-lite --steiger sets up (^0.10.0): steiger 0.7 pulls in zod 3.25.x, which the advisory GHSA-mrhx-c7xc-m3w5 (high) covers, and 0.10 is the version add-fsd-lite was checked on. Nothing was changed; raise it with: pnpm add -D -w steiger@^0.10.0',
    );
  });
});
