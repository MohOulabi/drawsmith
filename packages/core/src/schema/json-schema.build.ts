/**
 * Build-time only: generates the published JSON Schema from the zod schema.
 * Never imported by the package entry (it pulls in the TypeScript compiler).
 *
 * The descriptions come from the doc comments in `model/types.ts`, read with
 * the TypeScript parser, so the comments stay the one source of the format's
 * documentation. Output is deterministic: properties keep their declared
 * order, `$defs` are sorted by name, and the same source gives the same bytes.
 */

import ts from 'typescript';
import * as z from 'zod/mini';

import { JSON_SCHEMA_ID } from './schema-id';
import {
  ArrowHeadSchema,
  ColorSchema,
  DocIconSchema,
  DocSchema,
  EdgeSchema,
  EdgeStyleSchema,
  FontSchema,
  FragmentBranchSchema,
  GroupLayoutNameSchema,
  GroupLayoutSchema,
  GroupSchema,
  GroupStyleSchema,
  IconPathSchema,
  IdSchema,
  LayoutSchema,
  MessageRangeSchema,
  MetaSchema,
  NodeSchema,
  NodeStyleSchema,
  NotationSchema,
  PaddingSchema,
  PointSchema,
  PortSchema,
  ShapeSchema,
  TextRunSchema,
} from './schemas';

/** Each named schema becomes a `$defs` entry named after its TypeScript
 *  type, which is also where its descriptions are read from. */
export const DEFS: readonly [z.ZodMiniType, string][] = [
  [ArrowHeadSchema, 'ArrowHead'],
  [ColorSchema, 'Color'],
  [DocIconSchema, 'DocIcon'],
  [EdgeSchema, 'DiagramEdge'],
  [EdgeStyleSchema, 'EdgeStyle'],
  [FontSchema, 'FontName'],
  [FragmentBranchSchema, 'FragmentBranch'],
  [GroupSchema, 'DiagramGroup'],
  [GroupLayoutSchema, 'GroupLayout'],
  [GroupLayoutNameSchema, 'GroupLayoutName'],
  [GroupStyleSchema, 'GroupStyle'],
  [IconPathSchema, 'IconPath'],
  [IdSchema, 'Id'],
  [LayoutSchema, 'LayoutName'],
  [MessageRangeSchema, 'MessageRange'],
  [MetaSchema, 'Meta'],
  [NodeSchema, 'DiagramNode'],
  [NodeStyleSchema, 'NodeStyle'],
  [NotationSchema, 'Notation'],
  [PaddingSchema, 'Padding'],
  [PointSchema, 'Point'],
  [PortSchema, 'PortName'],
  [ShapeSchema, 'ShapeName'],
  [TextRunSchema, 'TextRun'],
];

/** Doc comments of a type and of its properties. */
export interface TypeDocs {
  description?: string;
  properties: Record<string, string>;
}

/** Joins wrapped lines, keeping blank lines and list items. */
function tidy(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n[ \t]*\n/)
    .map(paragraph =>
      paragraph
        .split(/\n(?=[ \t]*- )/)
        .map(line => line.replace(/\s+/g, ' ').trim())
        .join('\n')
    )
    .join('\n\n')
    .trim();
}

function docOf(node: ts.Node): string | undefined {
  const parts: string[] = [];
  for (const doc of ts.getJSDocCommentsAndTags(node)) {
    if (!ts.isJSDoc(doc)) continue;
    const text = ts.getTextOfJSDocComment(doc.comment);
    if (text) parts.push(text);
  }
  return parts.length > 0 ? tidy(parts.join('\n\n')) : undefined;
}

/** Reads the doc comments of every interface and type alias in a source
 *  file. */
export function readTypeDocs(source: string): Record<string, TypeDocs> {
  const file = ts.createSourceFile(
    'types.ts',
    source,
    ts.ScriptTarget.ES2022,
    true
  );
  const out: Record<string, TypeDocs> = {};
  for (const statement of file.statements) {
    if (ts.isInterfaceDeclaration(statement)) {
      const properties: Record<string, string> = {};
      for (const member of statement.members) {
        if (!ts.isPropertySignature(member)) continue;
        const name = member.name.getText(file).replace(/^['"]|['"]$/g, '');
        const doc = docOf(member);
        if (doc) properties[name] = doc;
      }
      out[statement.name.text] = { description: docOf(statement), properties };
    } else if (ts.isTypeAliasDeclaration(statement)) {
      out[statement.name.text] = {
        description: docOf(statement),
        properties: {},
      };
    }
  }
  return out;
}

export type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Puts `description` first, then the generated keys in their order. */
function describe(schema: Json, docs: TypeDocs | undefined): Json {
  if (!docs) return schema;
  const properties = schema.properties;
  if (isObject(properties))
    for (const [name, prop] of Object.entries(properties)) {
      const text = docs.properties[name];
      if (text && isObject(prop))
        properties[name] = { description: text, ...prop };
    }
  return docs.description
    ? { description: docs.description, ...schema }
    : schema;
}

/**
 * Generates `root` as JSON Schema with each of `defs` as a `$defs` entry,
 * described from `docs` by type name. Returns the draft URL, the root's own
 * keys, and the `$defs` sorted by name.
 */
export function generate(
  root: z.ZodMiniType,
  defs: readonly [z.ZodMiniType, string][],
  docs: Record<string, TypeDocs>
): { $schema: unknown; root: Json; defs: Json } {
  const registry = z.registry<{ id: string }>();
  for (const [schema, id] of defs) registry.add(schema, { id });
  const generated = z.toJSONSchema(root, {
    target: 'draft-2020-12',
    metadata: registry,
    unrepresentable: 'any',
    reused: 'inline',
    override: ctx => {
      if ((ctx.zodSchema as unknown) === MetaSchema) {
        ctx.jsonSchema.type = 'object';
        ctx.jsonSchema.propertyNames = { not: { const: '__proto__' } };
      }
    },
  }) as Json;

  const { $schema, $defs, ...rest } = generated;
  const sorted: Json = {};
  if (isObject($defs))
    for (const name of Object.keys($defs).sort()) {
      const def = $defs[name];
      if (isObject(def)) {
        const { id: _id, ...body } = def;
        sorted[name] = describe(body, docs[name]);
      }
    }
  return { $schema, root: rest, defs: sorted };
}

/**
 * The JSON Schema of the v1 document, with descriptions taken from
 * `typesSource` (the text of `model/types.ts`).
 */
export function buildJsonSchema(typesSource: string): Json {
  const docs = readTypeDocs(typesSource);
  const { $schema, root, defs } = generate(DocSchema, DEFS, docs);
  return {
    $schema,
    $id: JSON_SCHEMA_ID,
    title: 'Drawsmith document, version 1',
    ...describe(root, docs.DiagramDoc),
    $defs: defs,
  };
}

/** The schema as the bytes the package publishes. */
export function serializeJsonSchema(schema: Json): string {
  return `${JSON.stringify(schema, null, 2)}\n`;
}
