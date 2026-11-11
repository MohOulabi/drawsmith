import { describe, expect, it } from 'vitest';

import { buildJsonSchema, serializeJsonSchema } from './json-schema.build';
import { JSON_SCHEMA_ID } from './schema-id';
import { here, readText } from './test-files';
import { OBJECT_TYPES } from './test-keys';

const types = readText(here('../model/types.ts'));
const schema = buildJsonSchema(types);
const text = serializeJsonSchema(schema);

type Json = Record<string, unknown>;

describe('JSON Schema', () => {
  it('matches the snapshot (the bytes the package publishes)', async () => {
    // `.snap`, not `.json`, so the formatter leaves the exact bytes alone.
    await expect(text).toMatchFileSnapshot(
      './__snapshots__/document.schema.json.snap'
    );
  });

  it('is deterministic', () => {
    expect(serializeJsonSchema(buildJsonSchema(types))).toBe(text);
  });

  it('has the $id and draft', () => {
    expect(schema.$id).toBe(JSON_SCHEMA_ID);
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
  });

  it('describes every field of every object type', () => {
    const defs = schema.$defs as Record<string, Json>;
    const undocumented: string[] = [];
    for (const [type, keys] of OBJECT_TYPES) {
      const def = type === 'DiagramDoc' ? schema : defs[type];
      expect(def, type).toBeDefined();
      expect(def?.description, type).toBeTruthy();
      const props = def?.properties as Record<string, Json>;
      for (const key of keys)
        if (!props[key]?.description) undocumented.push(`${type}.${key}`);
    }
    expect(undocumented).toEqual([]);
  });

  it('rejects unknown keys on every object type', () => {
    const defs = schema.$defs as Record<string, Json>;
    for (const [type] of OBJECT_TYPES) {
      const def = type === 'DiagramDoc' ? schema : defs[type];
      expect(def?.additionalProperties, type).toBe(false);
    }
  });
});
