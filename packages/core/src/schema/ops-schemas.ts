/**
 * The op format as `zod/mini` schemas, built on the document's own schemas.
 * They describe ops in their canonical form, the form the published JSON
 * Schema of ops shows: `applyOps` itself reads ops by hand, and reads element
 * content more tolerantly, the way `coerceDoc` does.
 */

import * as z from 'zod/mini';

import {
  EdgeSchema,
  GroupSchema,
  IdSchema,
  NodeSchema,
  PointSchema,
} from './schemas';

type Obj = z.ZodMiniObject;

const optionalId = { id: z.optional(IdSchema) };
const index = z.int().check(z.gte(0));
const ids = z.array(IdSchema).check(z.minLength(1));
const names = z.array(z.string());

export const NodeContentSchema: Obj = z.extend(
  NodeSchema as unknown as Obj,
  optionalId
);
export const GroupContentSchema: Obj = z.extend(
  GroupSchema as unknown as Obj,
  optionalId
);
export const EdgeContentSchema: Obj = z.extend(
  EdgeSchema as unknown as Obj,
  optionalId
);
export const ConnectEdgeSchema: Obj = z.omit(EdgeContentSchema, {
  from: true,
  to: true,
});
export const FieldValuesSchema: z.ZodMiniType<Record<string, unknown>> =
  z.record(z.string(), z.unknown());

export const AddOpSchema: Obj = z.strictObject({
  op: z.literal('add'),
  node: z.optional(NodeContentSchema),
  group: z.optional(GroupContentSchema),
  edge: z.optional(EdgeContentSchema),
  at: z.optional(index),
});

export const ConnectOpSchema: Obj = z.strictObject({
  op: z.literal('connect'),
  from: IdSchema,
  to: IdSchema,
  edge: z.optional(ConnectEdgeSchema),
  at: z.optional(index),
});

export const UpdateOpSchema: Obj = z.strictObject({
  op: z.literal('update'),
  id: IdSchema,
  set: z.optional(FieldValuesSchema),
  unset: z.optional(names),
});

export const ReplaceOpSchema: Obj = z.strictObject({
  op: z.literal('replace'),
  node: z.optional(NodeSchema),
  group: z.optional(GroupSchema),
  edge: z.optional(EdgeSchema),
});

export const RemoveOpSchema: Obj = z.strictObject({
  op: z.literal('remove'),
  id: IdSchema,
});

export const MoveOpSchema: Obj = z.strictObject({
  op: z.literal('move'),
  ids,
  by: PointSchema,
});

export const GroupOpSchema: Obj = z.strictObject({
  op: z.literal('group'),
  ids,
  group: z.optional(GroupContentSchema),
  at: z.optional(index),
});

export const UngroupOpSchema: Obj = z.strictObject({
  op: z.literal('ungroup'),
  id: IdSchema,
});

export const ReorderOpSchema: Obj = z.strictObject({
  op: z.literal('reorder'),
  id: IdSchema,
  to: index,
});

export const DocumentOpSchema: Obj = z.strictObject({
  op: z.literal('document'),
  set: z.optional(FieldValuesSchema),
  unset: z.optional(names),
  order: z.optional(names),
});

/** Each op schema with the name of its type in `ops/types.ts`. */
export const OP_SCHEMAS: readonly [Obj, string][] = [
  [AddOpSchema, 'AddOp'],
  [ConnectOpSchema, 'ConnectOp'],
  [UpdateOpSchema, 'UpdateOp'],
  [ReplaceOpSchema, 'ReplaceOp'],
  [RemoveOpSchema, 'RemoveOp'],
  [MoveOpSchema, 'MoveOp'],
  [GroupOpSchema, 'GroupOp'],
  [UngroupOpSchema, 'UngroupOp'],
  [ReorderOpSchema, 'ReorderOp'],
  [DocumentOpSchema, 'DocumentOp'],
];

export const OpSchema: z.ZodMiniType = z.discriminatedUnion(
  'op',
  OP_SCHEMAS.map(([schema]) => schema) as unknown as [Obj, ...Obj[]]
);

/** A batch: the list `applyOps` takes. */
export const OpsSchema: z.ZodMiniType = z.array(OpSchema);
