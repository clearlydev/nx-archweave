import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFsdLikeCheck } from './fsd-like-check.ts';
import type { DoctorProject } from './doctor-projects.ts';

const make = (dirs: string[], withConfig = false) => {
  const root = mkdtempSync(join(tmpdir(), 'fsdlike-'));
  for (const dir of dirs) mkdirSync(join(root, dir), { recursive: true });
  if (withConfig) writeFileSync(join(root, 'toolkit.config.json'), '{ "preset": "solo" }\n');
  return root;
};

describe('fsd-like-structure', () => {
  it('warns when 2+ FSD layer dirs exist under src/ (pre-install collision signal)', () => {
    const root = make(['src/features', 'src/entities']);
    try {
      const check = buildFsdLikeCheck(root);
      expect(check.status).toBe('warning');
      expect(check.evidence).toEqual(expect.arrayContaining(['src/features', 'src/entities']));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('also scans apps/*/src', () => {
    const root = make(['apps/web/src/widgets', 'apps/web/src/pages']);
    try {
      expect(buildFsdLikeCheck(root).status).toBe('warning');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("counts FSD's Next.js layer names (_pages, _app)", () => {
    const root = make(['apps/site/src/_pages', 'apps/site/src/features']);
    try {
      const check = buildFsdLikeCheck(root);
      expect(check.status).toBe('warning');
      expect(check.evidence).toEqual(expect.arrayContaining(['apps/site/src/_pages']));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('0-1 layer dirs → pass', () => {
    const one = make(['src/features']);
    const none = make(['src/components']);
    try {
      expect(buildFsdLikeCheck(one).status).toBe('pass');
      expect(buildFsdLikeCheck(none).status).toBe('pass');
    } finally {
      rmSync(one, { recursive: true, force: true });
      rmSync(none, { recursive: true, force: true });
    }
  });

  it('our own post-install structure never warns: toolkit.config.json present → pass', () => {
    const root = make(['src/features', 'src/entities', 'src/shared'], true);
    try {
      const check = buildFsdLikeCheck(root);
      expect(check.status).toBe('pass');
      expect(check.message).toContain('toolkit');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('fsd-like-structure — managed means init recorded a preset', () => {
  it('a toolkit.config.json with only policy keys is not ours yet: an FSD-like layout still warns', () => {
    const root = make(['src/features', 'src/entities']);
    writeFileSync(join(root, 'toolkit.config.json'), '{ "review": { "enabled": true } }\n');
    try {
      expect(buildFsdLikeCheck(root)).toMatchObject({ status: 'warning', evidence: ['src/entities', 'src/features'] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('fsd-like-structure — which projects are scanned', () => {
  const project = (name: string, sourceRoot: string, fsdScan?: boolean): DoctorProject => ({ name, root: sourceRoot.replace(/\/src$/, ''), sourceRoot, tags: [], ...(fsdScan === undefined ? {} : { fsdScan }) });

  it('skips a project doctorProjects marks as backend or e2e (fsdScan: false), and scans the rest, libraries included', () => {
    const root = make(['apps/api/src/app', 'apps/api/src/shared', 'apps/web-e2e/src/pages', 'apps/web-e2e/src/shared', 'libs/ui/src/shared', 'libs/ui/src/entities']);
    try {
      const check = buildFsdLikeCheck(root, [
        project('api', 'apps/api/src', false),
        project('web-e2e', 'apps/web-e2e/src', false),
        project('ui', 'libs/ui/src'),
      ]);
      expect(check).toMatchObject({ status: 'warning', evidence: ['libs/ui/src/entities', 'libs/ui/src/shared'] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('a backend alone with app/ and shared/ no longer warns', () => {
    const root = make(['apps/api/src/app', 'apps/api/src/shared']);
    try {
      expect(buildFsdLikeCheck(root, [project('api', 'apps/api/src', false)]).status).toBe('pass');
      // without the mark (a caller that doesn't know) it is scanned as before
      expect(buildFsdLikeCheck(root, [project('api', 'apps/api/src')]).status).toBe('warning');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
