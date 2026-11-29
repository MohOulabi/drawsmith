/* Commands on the document's own fields, and on class and entity rows. */

import { directionsOf } from '../model/editing';
import { layoutOf } from '../model/layout-of';
import { regionOf } from '../model/region';
import { isStack } from '../model/stack';
import type {
  Color,
  DiagramDoc,
  DiagramGroup,
  Direction,
  Id,
  JsonValue,
  LayoutName,
  Meta,
} from '../model/types';
import type { Op } from '../ops/types';
import { isLocked, lookup } from './model';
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

/** Sets the flow direction: of the selected region (a group with a
 *  `layout` of its own, selected, or round everything selected), else of
 *  the diagram. Laying the diagram out again is separate work:
 *  `autoLayout` with a direction does both in one step. Does nothing for a
 *  direction the layout does not draw (`directionsOf`): a mind map or a
 *  sequence diagram reads only left to right or mirrored. */
export const setDirection: Command<DirectionArgs> = (ctx, args) => {
  const region = selectedRegion(ctx.doc, ctx.selection);
  const { offered, current } = directionsOf(ctx.doc, region?.id ?? null, ctx);
  if (!offered.includes(args.direction)) return NOTHING;
  if (!region?.layout)
    return field(ctx.doc.direction, 'direction', args.direction, 'TB');
  if (current === args.direction) return NOTHING;
  return {
    ops: [
      {
        op: 'update',
        id: region.id,
        set: { layout: { ...region.layout, direction: args.direction } },
      },
    ],
  };
};

/** The region the selection names: one group with a `layout` of its own
 *  selected, or the one that holds every selected element. */
function selectedRegion(
  doc: DiagramDoc,
  selection: readonly Id[]
): DiagramGroup | undefined {
  const first = selection[0];
  if (first === undefined) return undefined;
  const one = selection.length === 1 ? lookup(doc, first) : undefined;
  if (one?.kind === 'group' && one.el.layout && !isStack(one.el)) return one.el;
  // A stack's way is its axis: a stack is no region a direction is set on.
  const around = (id: Id) => {
    const g = regionOf(doc, id);
    return g?.layout && !isStack(g) ? g : undefined;
  };
  const region = around(first);
  return region && selection.every(id => around(id) === region)
    ? region
    : undefined;
}

/** Arguments of `setLayout`. */
export interface LayoutArgs {
  /** The layout algorithm. */
  layout: LayoutName;
}

/** Sets the layout algorithm. The layout the document would get with
 *  none of its own (the host's default for it, else the engine's choice)
 *  is written as no layout at all. */
export const setLayout: Command<LayoutArgs> = (ctx, args) =>
  field(
    ctx.doc.layout,
    'layout',
    args.layout,
    layoutOf({ ...ctx.doc, layout: undefined }, ctx)
  );

/** The grid styles the editor draws; `none` is no grid. */
export type GridStyle = 'dots' | 'lines' | 'none';

const GRID_STYLES: readonly string[] = ['dots', 'lines', 'none'];

/** The grid's size in canvas units when the document gives none. */
export const GRID_SIZE = 10;
/** The smallest grid size `setGridSize` writes. */
export const GRID_SIZE_MIN = 2;
/** The largest grid size `setGridSize` writes. */
export const GRID_SIZE_MAX = 400;

/** The editor's grid as a document keeps it. */
export interface EditorGrid {
  /** How it is drawn; `none` when it is off. */
  style: GridStyle;
  /** The side of one cell in canvas units. */
  size: number;
}

/** The editor's view settings, `meta.editor`, as a fresh object. */
function editorMeta(meta: Meta | undefined): Record<string, JsonValue> {
  const raw = meta?.editor;
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? { ...raw }
    : {};
}

/**
 * The editor's grid: `meta.editor.grid` (`dots` or `lines`; absent, `none`
 * or anything else, no grid) and `meta.editor.gridSize` (a whole number of
 * canvas units from `GRID_SIZE_MIN` to `GRID_SIZE_MAX`; absent or anything
 * else, `GRID_SIZE`). `meta` is the host's, so nothing here is checked by
 * the schema: whatever is there is read as safely as it can be.
 */
export function editorGrid(doc: DiagramDoc): EditorGrid {
  const editor = editorMeta(doc.meta);
  const style = GRID_STYLES.includes(editor.grid as string)
    ? (editor.grid as GridStyle)
    : 'none';
  const size = editor.gridSize;
  return {
    style,
    size:
      typeof size === 'number' &&
      Number.isInteger(size) &&
      size >= GRID_SIZE_MIN &&
      size <= GRID_SIZE_MAX
        ? size
        : GRID_SIZE,
  };
}

/** Sets or clears one field of `meta.editor`, dropping `meta.editor` and
 *  then `meta` when they are left empty. */
function setEditorField(
  doc: DiagramDoc,
  key: string,
  value: JsonValue | undefined
): CommandResult {
  const meta: Meta = doc.meta ?? {};
  const editor = editorMeta(meta);
  if (editor[key] === value) return NOTHING;
  if (value === undefined) delete editor[key];
  else editor[key] = value;
  let op: Op;
  if (Object.keys(editor).length > 0)
    op = { op: 'document', set: { meta: { editor } } };
  else if (Object.keys(meta).length > 1)
    op = { op: 'document', unset: ['meta.editor'] };
  else op = { op: 'document', unset: ['meta'] };
  return { ops: [op] };
}

/** Arguments of `setGrid`. */
export interface GridArgs {
  /** The grid. `none`, no grid, is the default and is not written. */
  grid: GridStyle;
}

/** Sets the editor's grid, kept in the document's `meta.editor.grid`:
 *  `dots` or `lines` shows it and snaps to it, `none` takes it away. */
export const setGrid: Command<GridArgs> = (ctx, args) => {
  const was = editorMeta(ctx.doc.meta).grid;
  if (!GRID_STYLES.includes(args.grid)) return NOTHING;
  if ((was ?? 'none') === args.grid) return NOTHING;
  return setEditorField(
    ctx.doc,
    'grid',
    args.grid === 'none' ? undefined : args.grid
  );
};

/** Shows the grid as dots when it is off, and takes it away when it is
 *  on. */
export const toggleGrid: Command<Record<string, never>> = ctx =>
  setGrid(ctx, {
    grid: editorGrid(ctx.doc).style === 'none' ? 'dots' : 'none',
  });

/** Arguments of `setGridSize`. */
export interface GridSizeArgs {
  /** The side of one cell in canvas units, rounded to a whole number and
   *  kept from `GRID_SIZE_MIN` to `GRID_SIZE_MAX`. `GRID_SIZE` is the
   *  default and is not written. */
  size: number;
}

/** Sets the size of the editor's grid, kept in `meta.editor.gridSize`. */
export const setGridSize: Command<GridSizeArgs> = (ctx, args) => {
  if (typeof args.size !== 'number' || !Number.isFinite(args.size))
    return NOTHING;
  const size = Math.min(
    GRID_SIZE_MAX,
    Math.max(GRID_SIZE_MIN, Math.round(args.size))
  );
  return setEditorField(
    ctx.doc,
    'gridSize',
    size === GRID_SIZE ? undefined : size
  );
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
  // A locked node's rows are its words, kept as its label is.
  if (found?.kind !== 'node' || isLocked(ctx, args.id)) return NOTHING;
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
