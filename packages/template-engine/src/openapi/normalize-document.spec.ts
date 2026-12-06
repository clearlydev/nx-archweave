import { readOpenApiDocument } from './normalize-document.ts';

const DOCUMENT = {
  openapi: '3.0.0',
  paths: {
    '/api/posts': {
      servers: [{ url: 'https://path-level.example' }],
      parameters: [],
      get: { operationId: 'Posts_list', servers: [{ url: 'https://operation-level.example' }], responses: { '200': { description: '' } } },
    },
  },
  info: { title: 'api', version: '1.0' },
  servers: [{ url: 'https://internal.example' }],
  components: { schemas: { PostDto: { type: 'object' } } },
};

describe('readOpenApiDocument', () => {
  it('drops servers from the document, every path item and every operation', () => {
    const result = readOpenApiDocument(JSON.stringify(DOCUMENT));
    expect(result.kind).toBe('document');
    const text = result.kind === 'document' ? result.text : '';
    expect(text).not.toContain('servers');
    expect(text).not.toContain('example');
    expect(result).toMatchObject({ kind: 'document', paths: 1 });
  });

  it('keeps the rest of the document as it was, as two-space JSON with a final newline', () => {
    const { servers: _servers, ...rest } = DOCUMENT;
    const expected = {
      ...rest,
      paths: { '/api/posts': { parameters: [], get: { operationId: 'Posts_list', responses: { '200': { description: '' } } } } },
    };
    expect(readOpenApiDocument(JSON.stringify(DOCUMENT))).toEqual({ kind: 'document', text: JSON.stringify(expected, null, 2) + '\n', paths: 1 });
  });

  it('takes OpenAPI 3.0 and 3.1', () => {
    expect(readOpenApiDocument('{"openapi":"3.0.3","paths":{}}').kind).toBe('document');
    expect(readOpenApiDocument('{"openapi":"3.1.0"}')).toEqual({ kind: 'document', text: '{\n  "openapi": "3.1.0"\n}\n', paths: 0 });
  });

  it('refuses YAML', () => {
    expect(readOpenApiDocument('openapi: 3.0.3\ninfo:\n  title: api\n')).toEqual({ kind: 'refused', reason: 'yaml' });
    expect(readOpenApiDocument('---\nopenapi: 3.1.0\n')).toEqual({ kind: 'refused', reason: 'yaml' });
    expect(readOpenApiDocument('# exported\nswagger: "2.0"\n')).toEqual({ kind: 'refused', reason: 'yaml' });
  });

  it('refuses Swagger 2.0', () => {
    expect(readOpenApiDocument('{"swagger":"2.0","paths":{}}')).toEqual({ kind: 'refused', reason: 'swagger-2' });
  });

  it("refuses JSON that isn't an OpenAPI 3.0 or 3.1 document", () => {
    for (const text of ['{"openapi":"3.2.0"}', '{"openapi":3}', '{"info":{}}', '[]', 'null', '"3.0.0"']) {
      expect(readOpenApiDocument(text)).toEqual({ kind: 'refused', reason: 'not-openapi-3' });
    }
  });

  it('refuses text that is neither JSON nor YAML', () => {
    expect(readOpenApiDocument('<html><body>login</body></html>')).toEqual({ kind: 'refused', reason: 'not-json' });
    expect(readOpenApiDocument('')).toEqual({ kind: 'refused', reason: 'not-json' });
  });
});
