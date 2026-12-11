import { describe, expect, it } from 'vitest';

import { buildFileJsonSchema } from './file-json-schema.build';
import { serializeJsonSchema } from './json-schema.build';
import { FILE_JSON_SCHEMA_ID, JSON_SCHEMA_ID } from './schema-id';
import { here, readText } from './test-files';

const types = readText(here('../file/types.ts'));
const schema = buildFileJsonSchema(types);
const text = serializeJsonSchema(schema);

type Json = Record<string, unknown>;

describe('JSON Schema of a file', () => {
  it('matches the snapshot (the bytes the package publishes)', async () => {
    await expect(text).toMatchFileSnapshot(
      './__snapshots__/file.schema.json.snap'
    );
  });

  it('is deterministic', () => {
    expect(serializeJsonSchema(buildFileJsonSchema(types))).toBe(text);
  });

  it('names the document schema beside it for each page', () => {
    expect(schema.$id).toBe(FILE_JSON_SCHEMA_ID);
    const page = (schema.$defs as Record<string, Json>).DiagramPage as Json;
    const doc = (page.properties as Record<string, Json>).doc as Json;
    // A relative reference, read against this schema's own address.
    const base = FILE_JSON_SCHEMA_ID.slice(
      0,
      FILE_JSON_SCHEMA_ID.lastIndexOf('/') + 1
    );
    expect(`${base}${doc.$ref as string}`).toBe(JSON_SCHEMA_ID);
  });

  it('describes every field and refuses unknown ones', () => {
    const page = (schema.$defs as Record<string, Json>).DiagramPage as Json;
    for (const def of [schema, page]) {
      expect(def.description).toBeTruthy();
      expect(def.additionalProperties).toBe(false);
      for (const [key, prop] of Object.entries(
        def.properties as Record<string, Json>
      ))
        expect(prop.description, key).toBeTruthy();
    }
  });
});
