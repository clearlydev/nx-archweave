/** Why a document given with `--input=file` was not taken. */
export type OpenApiDocumentRefusal = 'yaml' | 'swagger-2' | 'not-openapi-3' | 'not-json';

export type OpenApiDocumentRead = { kind: 'document'; text: string; paths: number } | { kind: 'refused'; reason: OpenApiDocumentRefusal };

/** OpenAPI 3.0 and 3.1, the versions orval 8 reads and add-openapi was checked with. */
const OPENAPI_3 = /^3\.[01](?:\.|$)/;
/** How a YAML OpenAPI or Swagger document starts: a document marker, a comment, or its version key. */
const YAML_START = /^\s*(?:---|#|(?:openapi|swagger)\s*:)/;

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `servers` would tie the generated client to one address; each app picks its own at run time. */
function dropServers(document: JsonObject): void {
  delete document['servers'];
  const paths = document['paths'];
  if (!isObject(paths)) return;
  for (const item of Object.values(paths)) {
    if (!isObject(item)) continue;
    delete item['servers'];
    for (const operation of Object.values(item)) if (isObject(operation)) delete operation['servers'];
  }
}

/**
 * Reads an OpenAPI document for the snapshot: OpenAPI 3.0 or 3.1 in JSON, with `servers` dropped
 * from the document, its path items and their operations, written back as two-space JSON. YAML is
 * refused rather than parsed, so the plugin needs no YAML parser at run time.
 */
export function readOpenApiDocument(text: string): OpenApiDocumentRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { kind: 'refused', reason: YAML_START.test(text) ? 'yaml' : 'not-json' };
  }
  if (isObject(parsed) && 'swagger' in parsed) return { kind: 'refused', reason: 'swagger-2' };
  if (!isObject(parsed) || typeof parsed['openapi'] !== 'string' || !OPENAPI_3.test(parsed['openapi'])) {
    return { kind: 'refused', reason: 'not-openapi-3' };
  }
  dropServers(parsed);
  const paths = isObject(parsed['paths']) ? Object.keys(parsed['paths']).length : 0;
  return { kind: 'document', text: JSON.stringify(parsed, null, 2) + '\n', paths };
}
