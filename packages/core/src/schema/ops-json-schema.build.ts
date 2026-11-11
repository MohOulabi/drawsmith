/**
 * Build-time only: generates the published JSON Schema of ops, the list
 * `applyOps` takes. Never imported by the package entry.
 *
 * It is self-contained: the document's element types it needs are copied into
 * its `$defs`, so a tool that takes ops as input can use it without fetching
 * the document's schema. Descriptions come from the doc comments in
 * `ops/types.ts`, and for element fields from `model/types.ts`.
 */

import type { Json, TypeDocs } from './json-schema.build';
import { DEFS, generate, readTypeDocs } from './json-schema.build';
import {
  ConnectEdgeSchema,
  EdgeContentSchema,
  FieldValuesSchema,
  GroupContentSchema,
  NodeContentSchema,
  OP_SCHEMAS,
  OpSchema,
  OpsSchema,
} from './ops-schemas';
import { OPS_JSON_SCHEMA_ID } from './schema-id';

/** Docs for a content type: the element's field docs, then its own. */
function content(
  own: TypeDocs | undefined,
  element: TypeDocs | undefined
): TypeDocs {
  return {
    description: own?.description,
    properties: { ...element?.properties, ...own?.properties },
  };
}

/**
 * The JSON Schema of ops, with descriptions taken from `modelTypes` and
 * `opTypes` (the texts of `model/types.ts` and `ops/types.ts`).
 */
export function buildOpsJsonSchema(modelTypes: string, opTypes: string): Json {
  const model = readTypeDocs(modelTypes);
  const ops = readTypeDocs(opTypes);
  const edgeContent = content(ops.EdgeContent, model.DiagramEdge);
  const docs: Record<string, TypeDocs> = {
    ...model,
    ...ops,
    NodeContent: content(ops.NodeContent, model.DiagramNode),
    GroupContent: content(ops.GroupContent, model.DiagramGroup),
    EdgeContent: edgeContent,
    ConnectEdge: {
      description: ops.ConnectOp?.properties.edge,
      properties: edgeContent.properties,
    },
  };
  const { $schema, root, defs } = generate(
    OpsSchema,
    [
      ...DEFS,
      ...OP_SCHEMAS,
      [OpSchema, 'Op'],
      [NodeContentSchema, 'NodeContent'],
      [GroupContentSchema, 'GroupContent'],
      [EdgeContentSchema, 'EdgeContent'],
      [ConnectEdgeSchema, 'ConnectEdge'],
      [FieldValuesSchema, 'FieldValues'],
    ],
    docs
  );
  return {
    $schema,
    $id: OPS_JSON_SCHEMA_ID,
    title: 'Drawsmith ops, version 1',
    description:
      'A batch of ops for applyOps: changes to a Drawsmith document, applied in order, all or none. Each op names elements by id.',
    ...root,
    $defs: defs,
  };
}
