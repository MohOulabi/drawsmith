/* Commands on the document's own fields, and on class and entity rows. */

import type {
  Color,
  Direction,
  Id,
  JsonValue,
  LayoutName,
  Meta,
} from '../model/types';
import type { Op } from '../ops/types';
import { lookup } from './model';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Sets one document field, or clears it when `value` is undefined or the
 *  field's default, so a default is never written. */
function field(
  current: unknown,
  key: string,
  value: unknown,
  fallback: unknown
): CommandResult {
  const clear = value === undefined || value === fallback;
  if (clear ? current === undefined : current === value) return NOTHING;
  return {
    ops: [
      clear
        ? { op: 'document', unset: [key] }
        : { op: 'document', set: { [key]: value } },
    ],
  };
}

/** Arguments of `setBackground`. */
export interface BackgroundArgs {
  /** The canvas colour. Null: the theme's. */
  color: Color | null;
}

/** Sets or clears the canvas background. */
export const setBackground: Command<BackgroundArgs> = (ctx, args) =>
  field(ctx.doc.background, 'background', args.color ?? undefined, undefined);

/** Arguments of `setDirection`. */
export interface DirectionArgs {
  /** The flow direction. */
  direction: Direction;
}

/** Sets the flow direction. Laying the diagram out again is separate work
 *  (see the store's version guard). */
export const setDirection: Command<DirectionArgs> = (ctx, args) =>
  field(ctx.doc.direction, 'direction', args.direction, 'TB');

/** Arguments of `setLayout`. */
export interface LayoutArgs {
  /** The layout algorithm. */
  layout: LayoutName;
}

/** Sets the layout algorithm. */
export const setLayout: Command<LayoutArgs> = (ctx, args) =>
  field(
    ctx.doc.layout,
    'layout',
    args.layout,
    ctx.doc.kind === 'mindmap' ? 'radial' : 'layered'
  );

/** The grid styles the editor draws. */
export type GridStyle = 'dots' | 'lines' | 'none';

/** Arguments of `setGrid`. */
export interface GridArgs {
  /** The grid. `dots` is the default and is not written. */
  grid: GridStyle;
}

/** Sets the editor's grid, kept in the document's `meta.editor.grid`. */
export const setGrid: Command<GridArgs> = (ctx, args) => {
  const meta: Meta = ctx.doc.meta ?? {};
  const raw = meta.editor;
  const editor: Record<string, JsonValue> =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
  if ((editor.grid ?? 'dots') === args.grid) return NOTHING;
  if (args.grid === 'dots') delete editor.grid;
  else editor.grid = args.grid;
  let op: Op;
  if (Object.keys(editor).length > 0)
    op = { op: 'document', set: { meta: { editor } } };
  else if (Object.keys(meta).length > 1)
    op = { op: 'document', unset: ['meta.editor'] };
  else op = { op: 'document', unset: ['meta'] };
  return { ops: [op] };
};

/** Arguments of the row commands. */
export interface RowArgs {
  /** The class or entity node. */
  id: Id;
  /** Which compartment. */
  section: number;
  /** Which row: the one to change or remove, or the one to add after (-1
   *  adds at the top). */
  row: number;
  /** The row's text (`setRow`). */
  text?: string;
  /** When the node has an explicit height, it grows or shrinks by this much
   *  per row added or removed. Absent: the height stays. */
  rowHeight?: number;
}

function rows(
  ctx: Parameters<Command<RowArgs>>[0],
  args: RowArgs,
  edit: (sections: string[][]) => number | false
): CommandResult {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'node') return NOTHING;
  const sections = (found.el.compartments ?? []).map(rs => [...rs]);
  const grow = edit(sections);
  if (grow === false) return NOTHING;
  const set: Record<string, unknown> = { compartments: sections };
  const h = found.el.h;
  if (grow !== 0 && h !== undefined && args.rowHeight)
    set.h = Math.max(1, h + grow * args.rowHeight);
  return { ops: [{ op: 'update', id: args.id, set }] };
}

/** Changes the text of one row. */
export const setRow: Command<RowArgs> = (ctx, args) =>
  rows(ctx, args, sections => {
    const rs = sections[args.section];
    if (!rs || rs[args.row] === undefined || rs[args.row] === args.text)
      return false;
    rs[args.row] = args.text ?? '';
    return 0;
  });

/** Adds an empty row after `row`; a missing compartment is created. */
export const addRow: Command<RowArgs> = (ctx, args) =>
  rows(ctx, args, sections => {
    if (args.section < 0 || args.section > sections.length) return false;
    const rs = sections[args.section] ?? [];
    sections[args.section] = rs;
    rs.splice(Math.max(0, args.row + 1), 0, args.text ?? '');
    return 1;
  });

/** Removes a row. The last row of the node stays; a compartment left empty
 *  goes when it is not the only one. */
export const removeRow: Command<RowArgs> = (ctx, args) =>
  rows(ctx, args, sections => {
    const rs = sections[args.section];
    const total = sections.reduce((a, s) => a + s.length, 0);
    if (!rs || rs[args.row] === undefined || total <= 1) return false;
    rs.splice(args.row, 1);
    if (rs.length === 0 && sections.length > 1)
      sections.splice(args.section, 1);
    return -1;
  });
