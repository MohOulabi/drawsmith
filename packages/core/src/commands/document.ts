/* Commands on the document's own fields, and on class and entity rows. */

import { directionsOf } from '../model/editing';
import { layoutOf } from '../model/layout-of';
import { regionOf } from '../model/region';
import { type RowRef, readRows, writeRows } from '../model/rows';
import { isStack } from '../model/stack';
import type {
  Color,
  DiagramDoc,
  DiagramGroup,
  Direction,
  Id,
  JsonValue,
  KindName,
  LayoutName,
  Meta,
} from '../model/types';
import type { Op } from '../ops/types';
import { isLocked, lookup } from './model';
import type { Command, CommandContext, CommandResult } from './types';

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

/** Arguments of the row commands: a row of a class or entity node, and
 *  what to do with it. */
export interface RowArgs {
  /** The node. Absent: the node of the selected row, else the one
   *  selected node. */
  id?: Id;
  /** Which compartment, from 0. Absent: the selected row's. */
  compartment?: number;
  /** Which row, from 0: the one to change, remove or move, or the one to
   *  add after (-1 adds at the top). Absent: the selected row. */
  row?: number;
  /** The row exactly as stored (`setRow`, `addRow`). */
  text?: string;
  /** The row as cells, in place of `text` (`setRow`, `addRow`). A
   *  compartment still in the older space form is written in tab form. */
  cells?: readonly string[];
  /** The new row starts as a copy of `row`, and `text` and `cells` are
   *  not read (`addRow`). */
  copy?: boolean;
  /** How many rows from `row` (`removeRow`). Absent: one. */
  count?: number;
  /** When the node has an explicit height, it grows or shrinks by this much
   *  per row added or removed. Absent: the height stays. */
  rowHeight?: number;
}

/** Arguments of `moveRow`: the row, and where it goes. */
export interface MoveRowArgs extends RowArgs {
  /** One place earlier or later, crossing into the next compartment at an
   *  end. What a key gives. */
  dir?: 'before' | 'after';
  /** Or its new place among the rows of `toCompartment`, counted without
   *  it. What a drop gives. Give `dir` or `index`. */
  index?: number;
  /** With `index`: the compartment it goes to. Absent: its own. */
  toCompartment?: number;
}

/** A row command's node, compartment and row, each from the arguments or
 *  else the selected row. `row` is undefined when neither names one. */
interface RowPlace {
  id: Id;
  compartment: number;
  row: number | undefined;
}

/** Where a row command acts: the place the arguments give, with what they
 *  leave out taken from the selected row, or the node from the one
 *  selected node. Undefined when no node is named. */
function placeOf(ctx: CommandContext, args: RowArgs): RowPlace | undefined {
  const [first, more] = ctx.selection;
  const id = args.id ?? ctx.row?.id ?? (more === undefined ? first : undefined);
  if (id === undefined) return undefined;
  const sel = ctx.row?.id === id ? ctx.row : null;
  const compartment = args.compartment ?? sel?.compartment ?? 0;
  const own = sel?.compartment === compartment ? sel.row : undefined;
  return { id, compartment, row: args.row ?? own };
}

/** What an edit did: how many rows it added (negative for removed), and
 *  where the selected row is afterwards (absent: where it was). False:
 *  nothing to do. */
type Edited = false | { grow: number; row?: RowRef | null };

/** Whether two lists of compartments hold the same rows. */
function sameRows(
  a: readonly (readonly string[])[],
  b: readonly (readonly string[])[]
): boolean {
  return (
    a.length === b.length &&
    a.every((rs, c) => {
      const other = b[c];
      return other?.length === rs.length && rs.every((r, i) => r === other[i]);
    })
  );
}

/** Runs `edit` on a fresh copy of the node's compartments, and gives the
 *  one op that writes them back, the node's own height grown by
 *  `rowHeight` for each row added. Nothing for a locked node, or when the
 *  rows come out the same. */
function rows(
  ctx: CommandContext,
  id: Id,
  rowHeight: number | undefined,
  edit: (sections: string[][], kind: KindName | undefined) => Edited
): CommandResult {
  const found = lookup(ctx.doc, id);
  // A locked node's rows are its words, kept as its label is.
  if (found?.kind !== 'node' || isLocked(ctx, id)) return NOTHING;
  const before = found.el.compartments ?? [];
  const sections = before.map(rs => [...rs]);
  const done = edit(sections, ctx.doc.kind);
  if (done === false || sameRows(before, sections)) return NOTHING;
  const set: Record<string, unknown> = { compartments: sections };
  const h = found.el.h;
  if (done.grow !== 0 && h !== undefined && rowHeight)
    set.h = Math.max(1, h + done.grow * rowHeight);
  const ops: Op[] = [{ op: 'update', id, set }];
  return done.row === undefined ? { ops } : { ops, row: done.row };
}

/**
 * Puts a row given as cells into a compartment's rows: in place of row
 * `at`, or before it when `insert`. A compartment in tab form, or a list
 * that stays a list, changes in that one row. A compartment in the older
 * space form, or a list the new cells make a table, is written again
 * whole, in tab form, so its cells keep their columns.
 */
function putCells(
  rs: string[],
  kind: KindName | undefined,
  at: number,
  cells: readonly string[],
  insert: boolean
): void {
  const read = readRows(rs, kind);
  const table =
    read.form === 'table' || writeRows([cells]).some(r => r.includes('\t'));
  if (rs.some(r => r.includes('\t')) || !table) {
    const [row = ''] = writeRows([cells], table ? 'table' : 'list');
    rs.splice(at, insert ? 0 : 1, row);
    return;
  }
  const all = read.cells.map(r => [...r]);
  all.splice(at, insert ? 0 : 1, [...cells]);
  rs.splice(0, rs.length, ...writeRows(all, 'table'));
}

/** Changes one row: to `text` exactly, or to `cells`. With no row named,
 *  the selected row. */
export const setRow: Command<RowArgs> = (ctx, args) => {
  const at = placeOf(ctx, args);
  const r = at?.row;
  if (!at || r === undefined) return NOTHING;
  return rows(ctx, at.id, undefined, (sections, kind) => {
    const rs = sections[at.compartment];
    if (rs?.[r] === undefined) return false;
    if (args.cells) putCells(rs, kind, r, args.cells, false);
    else rs[r] = args.text ?? '';
    return { grow: 0 };
  });
};

/** Adds a row after `row` (-1: at the top; no row named or selected: at
 *  the end), holding `text` or `cells`, or a copy of `row` with `copy`,
 *  else empty. A compartment one past the last is created. The new row is
 *  selected. */
export const addRow: Command<RowArgs> = (ctx, args) => {
  const at = placeOf(ctx, args);
  if (!at) return NOTHING;
  const c = at.compartment;
  return rows(ctx, at.id, args.rowHeight, (sections, kind) => {
    if (!Number.isInteger(c) || c < 0 || c > sections.length) return false;
    const rs = sections[c] ?? [];
    sections[c] = rs;
    const after = at.row ?? rs.length - 1;
    const index = Math.min(rs.length, Math.max(0, after + 1));
    if (args.copy) {
      const copied = rs[after];
      if (copied === undefined) return false;
      rs.splice(index, 0, copied);
    } else if (args.cells) putCells(rs, kind, index, args.cells, true);
    else rs.splice(index, 0, args.text ?? '');
    return { grow: 1, row: { id: at.id, compartment: c, row: index } };
  });
};

/** The row at reading place `place` among every row of `sections`, else
 *  the last one before it, else null. */
function rowNear(
  id: Id,
  sections: readonly (readonly string[])[],
  place: number
): RowRef | null {
  let last: RowRef | null = null;
  let seen = 0;
  for (let c = 0; c < sections.length; c++)
    for (let r = 0; r < (sections[c]?.length ?? 0); r++) {
      last = { id, compartment: c, row: r };
      if (seen++ === place) return last;
    }
  return last;
}

/** Removes `count` rows from `row` (one when absent). A compartment left
 *  empty goes when it is not the only one, and the last row may go too.
 *  The row that took its place is selected next, else the one before it,
 *  else none. */
export const removeRow: Command<RowArgs> = (ctx, args) => {
  const at = placeOf(ctx, args);
  const r = at?.row;
  if (!at || r === undefined || r < 0) return NOTHING;
  const c = at.compartment;
  const count = Math.max(1, Math.floor(args.count ?? 1));
  return rows(ctx, at.id, args.rowHeight, sections => {
    const rs = sections[c];
    if (rs?.[r] === undefined) return false;
    const gone = rs.splice(r, count).length;
    const dropped = rs.length === 0 && sections.length > 1;
    if (dropped) sections.splice(c, 1);
    let place = dropped ? 0 : r;
    for (let i = 0; i < c; i++) place += sections[i]?.length ?? 0;
    return { grow: -gone, row: rowNear(at.id, sections, place) };
  });
};

/** Where `moveRow` puts a row: a compartment and its place among that
 *  compartment's rows without it. */
interface RowDestination {
  compartment: number;
  index: number;
}

/** Where `args` sends row `r` of compartment `c`, or null for nowhere. */
function targetOf(
  sections: readonly (readonly string[])[],
  c: number,
  r: number,
  args: MoveRowArgs
): RowDestination | null {
  const size = sections[c]?.length ?? 0;
  if (args.dir === 'before') {
    if (r > 0) return { compartment: c, index: r - 1 };
    const prev = sections[c - 1];
    return prev ? { compartment: c - 1, index: prev.length } : null;
  }
  if (args.dir === 'after') {
    if (r < size - 1) return { compartment: c, index: r + 1 };
    return sections[c + 1] ? { compartment: c + 1, index: 0 } : null;
  }
  if (typeof args.index !== 'number' || !Number.isFinite(args.index))
    return null;
  const to = args.toCompartment ?? c;
  const rs = sections[to];
  if (!rs || !Number.isInteger(to)) return null;
  const room = to === c ? rs.length - 1 : rs.length;
  return {
    compartment: to,
    index: Math.min(room, Math.max(0, Math.round(args.index))),
  };
}

/** Whether `text` reads in `rs` as it read where it came from: a tab row
 *  among tab rows, a list row among list rows, or any row in an empty
 *  compartment. */
function fits(
  rs: readonly string[],
  text: string,
  kind: KindName | undefined
): boolean {
  if (rs.length === 0) return true;
  if (rs.some(r => r.includes('\t'))) return text.includes('\t');
  return (
    readRows(rs, kind).form === 'list' && readRows([text], kind).form === 'list'
  );
}

/** Moves a row one place (`dir`), crossing into the next compartment at
 *  an end, or to `index` among the rows of `toCompartment`. A compartment
 *  it leaves empty stays. A row that crosses into a compartment written
 *  another way is written as its cells. The row is selected at its new
 *  place. */
export const moveRow: Command<MoveRowArgs> = (ctx, args) => {
  const at = placeOf(ctx, args);
  const r = at?.row;
  if (!at || r === undefined) return NOTHING;
  const c = at.compartment;
  const sel = ctx.row;
  const column =
    sel?.id === at.id && sel.compartment === c && sel.row === r
      ? sel.column
      : undefined;
  return rows(ctx, at.id, undefined, (sections, kind) => {
    const rs = sections[c];
    const text = rs?.[r];
    if (!rs || text === undefined) return false;
    const to = targetOf(sections, c, r, args);
    const dest = to && sections[to.compartment];
    if (!to || !dest) return false;
    const cells = readRows(rs, kind).cells[r] ?? [text];
    rs.splice(r, 1);
    if (dest === rs || fits(dest, text, kind)) dest.splice(to.index, 0, text);
    else putCells(dest, kind, to.index, cells, true);
    const row: RowRef = {
      id: at.id,
      compartment: to.compartment,
      row: to.index,
    };
    return {
      grow: 0,
      row: column === undefined ? row : { ...row, column },
    };
  });
};
