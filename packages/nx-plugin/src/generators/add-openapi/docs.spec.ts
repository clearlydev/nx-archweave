import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OPENAPI_DEPENDENCIES, openApiCiLines } from '@nx-archweave/template-engine';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';
import { TRAILING_SLASH_DOCS } from './generator.ts';

const ROOT = join(__dirname, '../../../../..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf-8');
const en = read('docs/generators.md');
const ko = read('docs/ko-KR/generators.md');

describe('the add-openapi docs follow the code', () => {
  it("list every message fetch-openapi prints, word for word", () => {
    const [script] = renderTemplateFiles(`${generatorFilesDir('add-openapi', import.meta.url)}/fetch`, '.', { snapshot: 'libs/shared-types/openapi/api.json' });
    const messages = [...script.content.matchAll(/fail\(\s*['`]([^'`]+)['`]/g)].map((match) => match[1].replace(/\$\{code \?\? NO_CODE\}/, '<code>').replace(/\$\{response\.status\}/, '<status>'));
    expect(messages.length).toBeGreaterThanOrEqual(4);
    for (const message of messages) expect(en).toContain(`fetch-openapi: ${message}`);
    expect(en).toContain('fetch-openapi: could not reach OPENAPI_URL (no error code; check the host and port in OPENAPI_URL).');
  });

  it('name the versions add-openapi was checked on and the ranges it adds', () => {
    for (const text of [en, ko]) {
      for (const version of ['Nest 12.6.3', 'Next.js 16.4.6', 'orval 8.51.0']) expect(text).toContain(version);
      for (const dependency of OPENAPI_DEPENDENCIES) expect(text).toContain(`\`${dependency.name}@${dependency.range}\``);
    }
  });

  it('give the CI check lines', () => {
    for (const line of openApiCiLines('<shared-types>')) {
      expect(en).toContain(line);
      expect(ko).toContain(line);
    }
  });

  // GitHub's heading anchor: lower case, punctuation other than - dropped, spaces as -
  const anchors = (text: string) => [...text.matchAll(/^#{2,6} (.+)$/gm)].map((match) => match[1].toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replace(/ /g, '-'));

  it("have the heading the report's trailing-slash line links to, in both languages", () => {
    expect(TRAILING_SLASH_DOCS).toBe('https://github.com/clearlydev/nx-archweave/blob/main/docs/generators.md#trailing-slashes-with-nextjs');
    expect(anchors(en)).toContain('trailing-slashes-with-nextjs');
    expect(anchors(ko)).toContain('nextjs와-끝-슬래시');
    expect(en).toContain('](#trailing-slashes-with-nextjs)');
    expect(ko).toContain('](#nextjs와-끝-슬래시)');
  });

  it("say what skipTrailingSlashRedirect does to pages", () => {
    expect(en).toContain('the setting changes pages too: `/about/` answers 200 with the same page as `/about` instead of redirecting to it');
    expect(en).toContain('`href="team"` is `/about/team` from `/about/` and `/team` from `/about`');
    expect(ko).toContain('이 설정은 페이지에도 영향을 줘요. `/about/`이 `/about`으로 리다이렉트하지 않고 같은 페이지를 200으로 보여 줘요');
    expect(ko).toContain('`href="team"`은 `/about/`에서 `/about/team`, `/about`에서 `/team`');
  });

  it('say which Nest app --input=nest uses, and where add-backend records it', () => {
    expect(en).toContain('`nest` — the Nest app add-backend recorded (`api.root` in `toolkit.config.json`; without a record, the one in a folder named `api`)');
    expect(ko).toContain('`nest` — add-backend가 기록한 Nest 앱(`toolkit.config.json`의 `api.root`, 기록이 없으면 `api` 폴더의 앱)');
    expect(en).toContain("add-backend records the api's folder in `toolkit.config.json`");
    expect(ko).toContain('add-backend는 api 폴더를 `toolkit.config.json`에 기록해요');
  });

  it('say what the Next.js proxy does and does not do', () => {
    expect(en).toContain('Each path segment is decoded once and checked up to its first `;`');
    expect(en).toContain("Next.js's `trailingSlash: true` now works with the `/api` proxy");
    expect(en).toContain('a path ending in one slash is forwarded as it came');
    expect(en).toContain('**An API outside the workspace**');
    expect(en).toContain('needs `skipTrailingSlashRedirect: true` in `next.config.js`');
    expect(ko).toContain('이제 Next.js의 `trailingSlash: true`가 `/api` 프록시에서 동작해요');
    expect(ko).toContain('**워크스페이스 밖의 API**');
    // the measurements behind it live in the pull request, not in the docs
    for (const text of [en, ko]) expect(text).not.toMatch(/^\| `next\.config\.js` \|/m);
    expect(en).toContain("The proxy doesn't send `x-forwarded-for`, because a Route Handler can't tell a real client address from one the client made up.");
    expect(en).toContain('Path segments holding an encoded `/` or `\\` are refused');
    expect(en).toContain("The proxy sits in `shared/proxy`, apart from `shared/api`: don't import it from client code.");
    expect(ko).toContain('경로 조각은 한 번 디코딩한 뒤 첫 `;` 앞까지를 검사해요');
    expect(ko).toContain('슬래시 하나로 끝나는 경로를 받은 그대로 넘겨요');
    expect(ko).toContain('`next.config.js`에 `skipTrailingSlashRedirect: true`를 넣으세요');
    expect(ko).toContain('프록시는 `x-forwarded-for`를 보내지 않아요.');
    expect(ko).toContain('인코딩된 `/`나 `\\`가 든 경로 조각은 거절해요');
    expect(ko).toContain('프록시는 `shared/api`와 따로 `shared/proxy`에 둬요. 클라이언트 코드에서 import하지 마세요.');
  });

  it('state as many generators as generators.json registers', () => {
    const count = Object.keys(JSON.parse(read('packages/nx-plugin/generators.json')).generators).length;
    const files = ['README.md', 'README.ko-KR.md', 'AGENTS.md', 'docs/architecture.md', 'docs/ko-KR/architecture.md', 'docs/generators.md', 'docs/ko-KR/generators.md', 'docs/behavioral-contracts.md', 'docs/ko-KR/behavioral-contracts.md'];
    for (const file of files) {
      const stated = [...read(file).matchAll(/\b(?:[Aa]ll|[Tt]he|with) (\d+) generators\b|\b(\d+) generators and\b|제너레이터 (\d+)종/g)].map((match) => Number(match[1] ?? match[2] ?? match[3]));
      expect([file, stated.length > 0, stated.every((n) => n === count)]).toEqual([file, true, true]);
    }
  });

  it("say what the fetcher reads, what the proxy rewrites, and what isn't supported", () => {
    expect(en).toContain('An empty body is `undefined`; a body is parsed as JSON only when its Content-Type is `application/json` or `+json`');
    expect(en).toContain("A path in `API_URL` is ignored: only its origin is used.");
    expect(en).toContain("An absolute `Location` on `API_URL`'s origin is rewritten to the same path on the app only when the proxy would forward that path");
    expect(en).toContain('`x-client-ip`, `x-original-url` and `x-rewrite-url`');
    expect(en).toContain('A status outside 200–599 from the API becomes a 502');
    expect(en).toContain("Next.js's `basePath` isn't supported");
    expect(en).toContain('`openapi.ts` imports `AppModule` the way `main.ts` does');
    expect(en).toContain('already holds files');
    expect(ko).toContain('빈 본문은 `undefined`이고, Content-Type이 `application/json`이나 `+json`일 때만 JSON으로 읽어요');
    expect(ko).toContain('`API_URL`의 경로는 무시하고 출처만 써요.');
    expect(ko).toContain('`API_URL`과 같은 출처의 절대 `Location`은 프록시가 넘기는 경로일 때만 앱의 같은 경로로 바꿔 써요');
    expect(ko).toContain('`x-client-ip`·`x-original-url`·`x-rewrite-url`');
    expect(ko).toContain('API가 200~599 밖의 상태 코드로 답하면 502로 답해요');
    expect(ko).toContain('Next.js의 `basePath`는 지원하지 않아요.');
    expect(ko).toContain('`openapi.ts`는 `main.ts`와 같은 곳에서 `AppModule`을 import해요');
    expect(ko).toContain('이미 파일이 있으면');
  });

  it('put the query provider where steiger accepts it: src/app/query-provider.tsx for both frontends', () => {
    const readme = read('packages/nx-plugin/README.md');
    for (const text of [en, ko]) {
      expect(text).toContain('`src/app/query-provider.tsx`');
      expect(text).toContain('`app/query-provider.tsx`');
      expect(text).not.toMatch(/providers\/query-provider|app\/providers\.tsx/);
    }
    expect(readme).not.toMatch(/and the providers\b/);
    expect(readme).toContain('and the query provider in `app/query-provider.tsx`');
  });

  it('are listed in the plugin README', () => {
    expect(read('packages/nx-plugin/README.md')).toContain('| `add-openapi` |');
  });
});
