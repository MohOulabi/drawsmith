/**
 * Build-time only: generates the published JSON Schema of a file of
 * pages. Never imported by the package entry.
 *
 * The envelope is small and has no zod schema of its own (`validateFile`
 * checks it by hand), so its schema is written here. Each page's document
 * and the file's `meta` refer to the document's schema beside it,
 * `document.json`, which a relative `$ref` reaches from this schema's
 * `$id`. Descriptions come from the doc comments in `file/types.ts`.
 */
import { FILE_LIMITS, PAGE_ID_RE } from '../file/limits';
import { LIMITS } from '../model/constants';
import type { Json } from './json-schema.build';
import { readTypeDocs } from './json-schema.build';
import { FILE_JSON_SCHEMA_ID } from './schema-id';

/**
 * The JSON Schema of a version 1 file, with descriptions taken from
 * `typesSource` (the text of `file/types.ts`).
 */
export function buildFileJsonSchema(typesSource: string): Json {
  const docs = readTypeDocs(typesSource);
  const file = docs.DiagramFile;
  const page = docs.DiagramPage;
  const described = (text: string | undefined, schema: Json): Json =>
    text ? { description: text, ...schema } : schema;
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: FILE_JSON_SCHEMA_ID,
    title: 'Drawsmith file, version 1',
    ...described(file?.description, {}),
    type: 'object',
    properties: {
      $schema: described(file?.properties.$schema, {
        type: 'string',
        maxLength: LIMITS.linkLength,
      }),
      version: described(file?.properties.version, {
        type: 'number',
        const: 1,
      }),
      pages: described(file?.properties.pages, {
        type: 'array',
        minItems: 1,
        maxItems: FILE_LIMITS.pages,
        items: { $ref: '#/$defs/DiagramPage' },
      }),
      meta: described(file?.properties.meta, {
        $ref: 'document.json#/$defs/Meta',
      }),
    },
    required: ['version', 'pages'],
    additionalProperties: false,
    $defs: {
      DiagramPage: described(page?.description, {
        type: 'object',
        properties: {
          id: described(page?.properties.id, {
            type: 'string',
            pattern: PAGE_ID_RE.source,
          }),
          name: described(page?.properties.name, {
            type: 'string',
            maxLength: FILE_LIMITS.pageName,
          }),
          doc: described(page?.properties.doc, { $ref: 'document.json' }),
        },
        required: ['id', 'doc'],
        additionalProperties: false,
      }),
    },
  };
}
