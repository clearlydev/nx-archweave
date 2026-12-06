import { buildModuleBoundariesSection } from './module-boundaries.ts';

const TAGS = { frontend: 'scope:frontend', backend: 'scope:backend', shared: 'scope:shared' };

describe('buildModuleBoundariesSection', () => {
  // one sentence for every workspace, its condition inside it: a sentence that came and went with
  // add-openapi would leave the block out of date until add-agent-rules ran again
  it('sends shared code to a shared library, and says when API types are the exception', () => {
    expect(buildModuleBoundariesSection('en', TAGS).body.split('\n').slice(-4)).toEqual([
      'Never remove a tag or loosen the `depConstraints` to make an import pass; move the shared code into a `scope:shared`',
      'library instead. In a workspace that uses add-openapi, API request and response types are the exception: add-openapi',
      "generates them from the api's OpenAPI document into the shared-types library's `generated` entry, the frontend imports",
      'them from there and the api keeps its own DTOs, so they are never written into a library by hand.',
    ]);
    expect(buildModuleBoundariesSection('ko', TAGS).body.split('\n').slice(-4)).toEqual([
      'import를 통과시키려고 태그를 지우거나 `depConstraints`를 느슨하게 하지 않는다. 함께 쓰는 코드는 `scope:shared`',
      '라이브러리로 옮긴다. add-openapi를 쓰는 워크스페이스라면 API 요청·응답 타입은 예외다. add-openapi가 api의 OpenAPI',
      '문서로 shared-types 라이브러리의 `generated` 엔트리에 만들고, 프론트엔드는 거기서 import하며 api는 자기 DTO를',
      '쓴다. 그래서 이 타입은 라이브러리에 손으로 옮겨 적지 않는다.',
    ]);
  });
});
