import { describe, expect, it } from 'vitest';

import { serializeJsonSchema } from './json-schema.build';
import { buildOpsJsonSchema } from './ops-json-schema.build';
import { OPS_JSON_SCHEMA_ID } from './schema-id';
import { here, readText } from './test-files';

const model = readText(here('../model/types.ts'));
const ops = readText(here('../ops/types.ts'));
const schema = buildOpsJsonSchema(model, ops);
const text = serializeJsonSchema(schema);

type Json = Record<string, unknown>;

const OPS = [
  'AddOp',
  'ConnectOp',
  'UpdateOp',
  'ReplaceOp',
  'RemoveOp',
  'MoveOp',
  'GroupOp',
  'UngroupOp',
  'ReorderOp',
  'DocumentOp',
];

describe('JSON Schema of ops', () => {
  it('matches the snapshot (the bytes the package publishes)', async () => {
    await expect(text).toMatchFileSnapshot(
      './__snapshots__/ops.schema.json.snap'
    );
  });

  it('is deterministic', () => {
    expect(serializeJsonSchema(buildOpsJsonSchema(model, ops))).toBe(text);
  });

  it('is a list of ops, with its own $id', () => {
    expect(schema.$id).toBe(OPS_JSON_SCHEMA_ID);
    expect(schema.type).toBe('array');
    expect(schema.items).toEqual({ $ref: '#/$defs/Op' });
  });

  it('describes every op and every field of every op', () => {
    const defs = schema.$defs as Record<string, Json>;
    const undocumented: string[] = [];
    for (const name of [
      ...OPS,
      'NodeContent',
      'GroupContent',
      'EdgeContent',
      'ConnectEdge',
    ]) {
      const def = defs[name];
      expect(def?.description, name).toBeTruthy();
      expect(def?.additionalProperties, name).toBe(false);
      const props = def?.properties as Record<string, Json>;
      for (const key of Object.keys(props))
        if (key !== 'op' && !props[key]?.description)
          undocumented.push(`${name}.${key}`);
    }
    expect(undocumented).toEqual([]);
  });

  it('lets new elements leave out their id', () => {
    const defs = schema.$defs as Record<string, Json>;
    expect(defs.DiagramNode?.required).toContain('id');
    expect(defs.NodeContent?.required ?? []).not.toContain('id');
    expect(defs.EdgeContent?.required).toEqual(['from', 'to']);
    expect(Object.keys(defs.ConnectEdge?.properties as Json)).not.toContain(
      'from'
    );
  });
});
