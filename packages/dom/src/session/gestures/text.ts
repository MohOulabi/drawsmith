// Editing text where it is drawn: a node's label, an edge's label or a
// frame's title. A double click on the element, Enter or F2 with it
// selected, or a printable key with one node selected opens a field over
// the text. A frame's title is reached even when it has none: a double
// click in its title strip (`titleStrip`), on open canvas or the frame's
// own border, opens it; the field is a plain record in the overlay, which a binding
// builds a real text field from, and what happens in it comes back
// through `field`. The drawn text is left out of the scene while the
// field is open, so only one copy shows.
//
// A node in a picture whose positions are the document's grows as it is
// typed into, as layout would size it, inside one live edit: its edges are
// rerouted and its frames refitted a frame at a time, and the whole edit
// is one undo step. A node whose size the document fixes keeps its width
// and grows only in height, so no text is ever cut. An edge label, a
// frame title and a node in a sequence diagram or a mind map push nothing
// while they are typed: the field shows the text where it is drawn, and
// the text is written when the edit ends, as one command, after which the
// diagram is drawn again from the document. A member of a stack is
// written that way too, so the stack moves what follows it.
//
// The text tool places text elements (nodes of the `text` shape): a click
// on empty canvas adds one with its first line where the pointer is and
// opens its field at once; a click on a node, a line or a frame edits its
// text, as a double click does. A node added this way (by the text tool,
// or by `place.add` asked to open its field) is added inside the live
// edit its field grows in, so the add and what is typed are one undo
// step; a text element still empty when its field closes is taken back
// with no step at all. The tool goes back to select when the edit ends,
// unless Shift was held for the click.
//
// A cell of a row of a table or a class box is typed in by the same
// field, as plain text: with a row selected, F2 opens its cell (the one
// clicked, else the first), a typed character starts its first cell, and
// a double click opens the cell under the pointer. The field stands over
// the cell's box (`rowBoxes`), Enter writes the cell through `setRow` as
// one undo step and keeps the row selected, Escape cancels, and Tab and
// Shift+Tab write it and open the next or previous cell, going on to the
// next or previous row, Tab past the last cell of the last row adding a
// row (`addRow`) and opening its first cell once it is drawn.

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
  NodeBox,
  Point,
  Rect,
  RunStyle,
  TextRun,
} from '@drawsmith/core';
import { isUsableLink, LIMITS } from '@drawsmith/core';
import {
  isSeated,
  lockedBy,
  readRows,
  writeRows,
} from '@drawsmith/core/document';
import {
  addNode,
  addRow,
  ancestors,
  clearRunStyle,
  lookup,
  type NodeContent,
  patch,
  type RichText,
  refitRuns,
  relabel,
  replaceText,
  runStyleOver,
  setRow,
  setRunStyle,
} from '@drawsmith/core/edit';
import {
  isTurned,
  measure,
  normalAngle,
  ownElements,
  type RowBox,
  resizedAbout,
  type Scene,
  type SceneElement,
  type SceneText,
  type TextBlock,
} from '@drawsmith/core/svg';
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import { runsFromHtml } from '../../clipboard/html-runs';
import { typesCharacter } from '../../keys/chord';
import { DEFAULT_LABELS, type Labels, regionWords } from '../../labels';
import type { FieldEvent, FieldReply, TextField } from '../field';
import { fieldLooks, joinsOf } from '../field-looks';
import { REGION_CHIP } from '../overlay';
import type { Picture } from '../picture';
import { addInRegion, addsFirst } from './region-place';
import { gapAt } from './stack';
import type {
  GestureContext,
  LiveEdit,
  PressInput,
  SessionGesture,
  Target,
} from './types';

/** Below this size on screen, in pixels, the field's text stops getting
 *  smaller as the view zooms out, so what is typed can still be read. */
export const MIN_FIELD_FONT = 12;
/** The tool with which a click places a text element, or edits the text
 *  of what it lands on. */
export const TEXT_TOOL = 'text';
/** The shape of a text element. */
const TEXT_SHAPE = 'text';
const INK = 'var(--drawsmith-ink)';

type Kind = TextField['kind'];
type Part = TextField['part'];
type Align = TextField['align'];
/** A cell of a row of a table or a class box: the row, and which of the
 *  cells drawn in it (`rowBoxes`). */
type Cell = NonNullable<TextField['cell']>;

/** Where a block of text is laid out. */
export interface Placed {
  /** The x its lines are aligned to: their left, middle or right. */
  x: number;
  /** The top of the first line's box. */
  top: number;
  align: Align;
  block: TextBlock;
  color: string;
  family: string | null;
}

interface Open {
  id: Id;
  kind: Kind;
  part: Part;
  /** The text when editing began, and the text the field starts with. */
  original: string;
  initial: string;
  value: string;
  /** The label's runs as typed so far, and as they were when editing
   *  began. */
  runs: TextRun[] | undefined;
  originalRuns: TextRun[] | undefined;
  /** The selection in the field, as offsets of `value`. */
  selection: [number, number];
  /** Counts the session's own changes to the text and its looks. */
  revision: number;
  /** The field's own steps, once the session has changed its looks: what
   *  undo and redo go back and forward to. */
  undo: Step[];
  redo: Step[];
  /** When text was last typed, for telling bursts of typing apart. */
  typedAt: number;
  serial: number;
  name: string;
  /** The live edit a node grows in, or null when the text is written as
   *  one command at the end. */
  edit: LiveEdit | null;
  /** A node whose size the document fixes: its height when editing began,
   *  which it never goes below. */
  fixedH: number | null;
  /** Where the text was last laid out. */
  at: Placed;
  /** What is drawn behind an edge label or a frame title. */
  backing: string | null;
  /** The node was added in this edit, which its field closes: kept with
   *  what was typed, even on Escape, unless it is a text element left
   *  empty, which goes. */
  added: boolean;
  /** The text tool chose this edit and goes back to select when it ends
   *  (false when Shift kept it). */
  toolBack: boolean;
  /** The cell of a row this field types in, written through `setRow`
   *  when it ends; null for a label or a title. */
  cell: Cell | null;
}

/** An element with `runs` as its label's runs, or with none. */
function withRuns<T extends { labelRuns?: TextRun[] }>(
  el: T,
  runs: TextRun[] | undefined
): T {
  const { labelRuns: _, ...rest } = el;
  return (runs ? { ...rest, labelRuns: runs } : rest) as T;
}

/** The field's text, its looks and its selection at one moment. */
interface Step {
  value: string;
  runs: TextRun[] | undefined;
  selection: [number, number];
}

/** The most steps a field keeps. */
const FIELD_STEPS = 100;
/** A pause in typing this long, in milliseconds, ends a step. */
const TYPING_PAUSE = 1000;

/** What a chord does to the field's own steps: Mod+Z undoes, Mod+Shift+Z
 *  and Mod+Y redo. */
export function stepKey(
  e: Extract<FieldEvent, { type: 'key' }>
): 'undo' | 'redo' | undefined {
  if (!e.mod || e.alt || e.composing) return undefined;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shift ? 'redo' : 'undo';
  return k === 'y' && !e.shift ? 'redo' : undefined;
}

/** The run of text elements that draws a block's lines that are not
 *  empty, in its font: where it starts, how long it is, and which line of
 *  the block it starts with. */
export function findRun(
  elements: readonly SceneElement[],
  block: TextBlock
): { at: number; count: number; line: number } | null {
  const lines = block.lines.filter(l => l !== '');
  const line = block.lines.findIndex(l => l !== '');
  for (let at = 0; lines.length && at + lines.length <= elements.length; at++)
    if (
      lines.every((l, j) => {
        const el = elements[at + j];
        return (
          el?.type === 'text' &&
          el.text === l &&
          el.fontSize === block.font.size
        );
      })
    )
      return { at, count: lines.length, line };
  return null;
}

/** The physical side `text-anchor` pins a line to. */
export function sideOf(anchor: SceneText['textAnchor'], rtl: boolean): Align {
  if (anchor === 'middle') return 'center';
  return (anchor === 'start') !== rtl ? 'left' : 'right';
}

/** The middle of a line by length. */
export function midpointOf(points: readonly Point[]): Point {
  let left = 0;
  for (let i = 1; i < points.length; i++)
    left += dist(points[i - 1] as Point, points[i] as Point);
  left /= 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const len = dist(a, b);
    if (left <= len) {
      const t = len > 0 ? left / len : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= len;
  }
  return points[0] ?? { x: 0, y: 0 };
}

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function nameOf(doc: DiagramDoc, id: Id): string {
  return lookup(doc, id)?.el.label?.trim() || id;
}

/** The accessible name of the field for an element. */
export function fieldName(
  doc: DiagramDoc,
  id: Id,
  labels: Labels = DEFAULT_LABELS
): string {
  const found = lookup(doc, id);
  // A region with no name of its own is named by what it is: Mind map.
  if (found?.kind === 'group')
    return labels.editTitle(
      found.el.layout && found.el.layout.name !== 'stack'
        ? regionWords(found.el, labels)
        : nameOf(doc, id)
    );
  const e = found?.el as DiagramEdge;
  return found?.kind === 'edge' && !e.label?.trim()
    ? labels.editLineLabel(nameOf(doc, e.from), nameOf(doc, e.to))
    : labels.editLabel(nameOf(doc, id));
}

/**
 * What text of element `id` can be edited: none when it does not exist,
 * is locked, or is not drawn as something with text (a group that is not
 * a frame, a hidden element).
 */
export function editablePart(
  doc: DiagramDoc,
  picture: Picture,
  id: Id
): { kind: Kind; part: Part } | null {
  const found = lookup(doc, id);
  if (!found || lockedBy(doc, id) !== undefined) return null;
  if (found.kind === 'node')
    return picture.node(id) ? { kind: 'node', part: 'node' } : null;
  if (found.kind === 'edge')
    return picture.edge(id) ? { kind: 'edge', part: 'edge-label' } : null;
  // A region is named on its chip, as a frame by its title.
  return (picture.group(id) || picture.region(id)) &&
    !(found.el as DiagramGroup).collapsed
    ? { kind: 'group', part: 'frame-title' }
    : null;
}

/**
 * The strip along the top of a frame where its title is drawn, or would
 * be: the frame's width, and as tall as the title's backing with the same
 * room above and below it (one line of the title's font when it has none).
 * Only a double click that hits nothing else there opens the title, so a
 * member, a line or a label in the strip keeps its own clicks.
 */
export function titleStrip(
  box: { x: number; y: number; w: number; h: number },
  titleHeight: number,
  inset: number
): { x: number; y: number; w: number; h: number } {
  const room = Math.round(inset * 0.6);
  return {
    x: box.x,
    y: box.y,
    w: box.w,
    h: Math.min(box.h, titleHeight + 2 * room),
  };
}

/** What a key in the field does. Enter while an input method composes is
 *  the method's: it confirms what was composed. */
/** The look a chord in a field turns on or off: Mod+B bold, Mod+I
 *  italic, Mod+U underline, Mod+Shift+X a line through, Mod+K a link
 *  (asked of the binding), Mod+\\ clears them all; undefined for any
 *  other key. */
export function runKey(
  e: Extract<FieldEvent, { type: 'key' }>
): keyof RunStyle | 'clear' | undefined {
  if (!e.mod || e.alt || e.composing) return undefined;
  const k = e.key.toLowerCase();
  if (e.shift) return k === 'x' ? 'strikethrough' : undefined;
  return k === 'b'
    ? 'fontWeight'
    : k === 'i'
      ? 'italic'
      : k === 'u'
        ? 'underline'
        : k === 'k'
          ? 'link'
          : k === '\\'
            ? 'clear'
            : undefined;
}

export function fieldKey(
  e: Extract<FieldEvent, { type: 'key' }>
): 'commit' | 'cancel' | 'newline' | 'pass' {
  if (e.composing) return 'pass';
  if (e.key === 'Escape') return 'cancel';
  if (e.key === 'Tab') return 'commit';
  if (e.key !== 'Enter' || e.shift) return 'pass';
  return e.alt || e.mod ? 'newline' : 'commit';
}

/**
 * The field for text placed at `at`, at a zoom: the lines wrap where the
 * drawn ones do, and below `MIN_FIELD_FONT` on screen the field is scaled
 * up about its middle so it can still be read.
 */
export function fieldAt(
  at: Placed,
  zoom: number,
  base: Omit<TextField, 'x' | 'y' | 'w' | 'h' | 'align' | 'outline'> & {
    pad: number;
  }
): TextField {
  const b = at.block;
  // A unit past the widest line, so the field never breaks a line the
  // drawn text keeps whole, and no wider than the width it was wrapped at.
  const w = b.w + 1;
  const x =
    at.align === 'center'
      ? at.x - w / 2
      : at.align === 'left'
        ? at.x
        : at.x - w;
  const k = Math.max(1, MIN_FIELD_FONT / (b.font.size * zoom));
  return {
    ...base,
    x: x + (w - w * k) / 2,
    y: at.top + (b.h - b.h * k) / 2,
    w: w * k,
    h: b.h * k,
    pad: base.pad * k,
    align: at.align,
    fontSize: b.font.size * k,
    lineHeight: b.lineHeight * k,
    outline: 1 / zoom,
    // Grown past the drawing, it is read against a surface of its own.
    background:
      k > 1 ? (base.background ?? 'var(--drawsmith-surface)') : base.background,
  };
}

/** The text gesture, with the way the session opens a field itself. */
export interface TextGesture extends SessionGesture {
  /** Opens the text field of `id`, as Enter does with it selected; false
   *  when it cannot be edited there or a field is open already. */
  /** Opens the text field of `id`, with `typed` in place of its text
   *  when a key started it. */
  open(id: Id, typed?: string): boolean;
  /** Adds `node` with its top-left at `at` inside a live edit and opens
   *  its field once it is drawn; see the comment at the top. The new
   *  node's id, or null when nothing was added. Into a group with
   *  `stack` it takes turn `index` there and no place. */
  add(node: NodeContent, at: Point, index?: number): Id | null;
  /** Whether a typed character would start editing now: the one
   *  selected node's text, or the first node of an empty document whose
   *  kind says what adding runs (the first topic of a mind map). */
  types(): boolean;
  /** Whether the field open now types in a cell of a row, whose Tab goes
   *  to the next cell. */
  inCell(): boolean;
}

export const createTextEdit = (ctx: GestureContext): TextGesture => {
  let open: Open | null = null;
  let serial = 0;
  /** Text written as one command: the drawn text stays out of the scene
   *  until the picture drawn from the new document is shown, so the old
   *  text does not show meanwhile. */
  let pending: {
    id: Id;
    part: Part;
    picture: Picture | null;
    cell?: Cell;
  } | null = null;
  /** The first cell of a row Tab just added, opened once it is drawn. */
  let waitingCell: { id: Id; cell: Cell } | null = null;
  let record: { key: string; scene: Scene; field: TextField } | null = null;
  /** A node added in a live edit, waiting to be drawn before its field
   *  opens. */
  let waiting: { id: Id; edit: LiveEdit; toolBack: boolean } | null = null;
  /** A press with the text tool, acted on when it is let go. */
  let pressed: PressInput | null = null;
  let shown: { from: Scene; key: string; scene: Scene } | null = null;

  const doc = (): DiagramDoc => ctx.store.getState().doc;

  /** The text of the element as `measure` would set it with `value`. */
  function blockOf(
    o: Pick<Open, 'id' | 'kind' | 'value' | 'edit'> & {
      runs?: TextRun[] | undefined;
    },
    p: Picture
  ): TextBlock | undefined {
    const el = lookup(doc(), o.id)?.el;
    if (!el) return;
    if (o.kind === 'node')
      return o.edit
        ? p.measured.nodes.find(t => t.id === o.id)?.label
        : ctx.measureNode(
            withRuns({ ...(el as DiagramNode), label: o.value }, o.runs)
          )?.text.label;
    const m = ctx.measurer();
    if (!m) return;
    // An empty label is measured as one letter, for its font and line.
    const label = o.value || 'x';
    const e = el as DiagramEdge;
    const g = el as DiagramGroup;
    const out = measure(
      o.kind === 'edge'
        ? {
            version: 1,
            nodes: [{ id: e.from }, { id: e.to }],
            edges: [withRuns({ ...e, label }, o.value ? o.runs : undefined)],
          }
        : {
            version: 1,
            nodes: [],
            edges: [],
            groups: [
              withRuns<DiagramGroup>(
                { id: g.id, label, ...(g.style && { style: g.style }) },
                o.value ? o.runs : undefined
              ),
            ],
          },
      {
        shapes: ctx.shapes,
        measurer: m,
        ...(ctx.theme ? { theme: ctx.theme } : {}),
      }
    );
    const b = o.kind === 'edge' ? out.edges[0]?.label : out.groups[0]?.title;
    if (!b || o.value) return b;
    return {
      ...b,
      lines: [''],
      widths: [0],
      w: 0,
      h: b.lineHeight,
      rtl: false,
    };
  }

  /** Where the drawn text of element `id` is, read from the scene. */
  function drawn(p: Picture, id: Id, part: Part, block?: TextBlock) {
    const item = p.scene.items.find(it => it.id === id && it.part === part);
    if (!item || !block) return null;
    // A frame title too wide for its frame is drawn cut short: its first
    // drawn line is read as it is.
    const r =
      part === 'frame-title'
        ? { at: 1, count: 1, line: 0 }
        : findRun(item.elements, block);
    const t = r && item.elements[r.at];
    if (t?.type !== 'text') return null;
    const back = item.elements[(r?.at ?? 0) - 1];
    return {
      at: {
        x: t.x,
        top: t.y - block.baseline - (r?.line ?? 0) * block.lineHeight,
        align: sideOf(t.textAnchor, t.direction === 'rtl'),
        block,
        color: t.fill,
        family: t.fontFamily ?? null,
      },
      backing: back?.type === 'path' ? back.fill : null,
      run: r,
      index: p.scene.items.indexOf(item),
    };
  }

  /** Where the text of `o` is laid out now. A node that grows is read
   *  from the scene; anything else keeps where it was, the new lines
   *  kept about the same middle (a frame title, the same top). */
  function place(o: Open): Placed | null {
    if (o.cell) return cellPlaced(o.id, o.cell, o.value);
    const p = ctx.picture();
    const b = p && blockOf(o, p);
    if (!p || !b) return null;
    if (o.edit) {
      const d = drawn(p, o.id, 'node', b);
      if (d) return d.at;
    }
    const at = o.at;
    if (o.kind !== 'group')
      return { ...at, block: b, top: at.top + (at.block.h - b.h) / 2 };
    // A region's name is typed where its chip is.
    if (p.region(o.id)) return { ...at, block: b };
    const box = p.group(o.id);
    if (!box) return null;
    const inset = DEFAULT_THEME.frame.titleInset;
    return {
      ...at,
      block: b,
      x: b.rtl ? box.x + box.w - inset : box.x + inset,
      align: b.rtl ? 'right' : 'left',
    };
  }

  /** Where the first line of a node's label will be drawn when it has
   *  none yet: read from the node drawn with one letter, so the field
   *  stands in the shape's own text area, aligned as its style says. */
  function unwritten(
    p: Picture,
    node: DiagramNode,
    kind: Kind
  ): { at: Placed; backing: null } | null {
    if (kind !== 'node' || node.label) return null;
    const one = { ...node, label: 'x' };
    const m = ctx.measureNode(one);
    const item = m && p.nodeItemWith(one, m.text, m.size);
    const b = m?.text.label;
    const r = item && b ? findRun(item.elements, b) : null;
    const t = r && item?.elements[r.at];
    if (!b || t?.type !== 'text') return null;
    return {
      at: {
        x: t.x,
        top: t.y - b.baseline,
        align: sideOf(t.textAnchor, t.direction === 'rtl'),
        block: b,
        color: t.fill,
        family: t.fontFamily ?? null,
      },
      backing: null,
    };
  }

  /** Where text not drawn yet goes: the middle of a node, the middle of
   *  an edge's label (or of its line), the top left of a frame. */
  function fresh(p: Picture, id: Id, kind: Kind, b: TextBlock): Placed {
    let c: Point = { x: 0, y: 0 };
    let align: Align = 'center';
    const box = p.box(id);
    const path = p.edge(id);
    const region = kind === 'group' ? p.region(id) : undefined;
    if (region) {
      // Over the region's chip, above its top leading corner.
      const zoom = ctx.view.zoom();
      const rtl =
        ctx.element.ownerDocument.defaultView?.getComputedStyle(ctx.element)
          .direction === 'rtl';
      const pad = REGION_CHIP.pad / zoom;
      c = {
        x: rtl ? region.x + region.w - pad : region.x + pad,
        y: region.y - (REGION_CHIP.gap + REGION_CHIP.h / 2) / zoom,
      };
      align = rtl ? 'right' : 'left';
    } else if (kind === 'group' && box) {
      const inset = DEFAULT_THEME.frame.titleInset;
      c = { x: box.x + inset, y: box.y + Math.round(inset * 0.6) + b.h / 2 };
      align = 'left';
    } else if (path) {
      const r = path.label;
      c = r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : midpointOf(path.points);
    } else if (box) c = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    return {
      x: c.x,
      top: c.y - b.h / 2,
      align,
      block: b,
      color: INK,
      family: null,
    };
  }

  function fieldOf(o: Open): TextField | null {
    const p = ctx.picture();
    if (!p) return null;
    const zoom = ctx.view.zoom();
    const key = `${o.serial}|${zoom}|${o.value}|${p.version}|${o.revision}|${o.selection.join()}|${JSON.stringify(o.runs ?? null)}`;
    if (record?.key === key && record.scene === p.scene) return record.field;
    const at = place(o);
    if (!at) return null;
    o.at = at;
    const field = fieldAt(at, zoom, {
      id: o.id,
      kind: o.kind,
      part: o.part,
      ...(o.cell && { cell: o.cell }),
      serial: o.serial,
      initial: o.initial,
      runs: o.runs ?? null,
      value: o.value,
      looks: null,
      selection: { from: o.selection[0], to: o.selection[1] },
      over: runStyleOver(rich(o), o.selection[0], o.selection[1]),
      revision: o.revision,
      select: o.initial === o.original ? 'all' : 'end',
      name: o.name,
      // Room for the caret by a node's text; the backing's own reach by
      // an edge label's or a frame title's.
      pad: o.kind === 'node' ? 2 : 3,
      fontSize: 0,
      fontWeight: at.block.font.weight,
      fontFamily: at.family,
      italic: at.block.font.italic === true,
      lineHeight: 0,
      color: at.color,
      background:
        o.kind === 'node' && !o.cell
          ? null
          : (o.backing ?? 'var(--drawsmith-background)'),
    });
    const style = (lookup(doc(), o.id)?.el as DiagramNode | undefined)?.style;
    // A cell is plain text: no looks, and no line through or under it.
    field.looks = o.cell
      ? null
      : fieldLooks(
          o.runs,
          field.fontSize,
          { underline: style?.underline, strikethrough: style?.strikethrough },
          joinsOf(at.block)
        );
    // A turned node's label is laid out in its own frame and drawn turned
    // about the middle of its box: so is the field over it.
    const box = o.kind === 'node' ? p.node(o.id) : undefined;
    if (box && isTurned(box)) {
      field.angle = normalAngle(box.angle as number);
      field.origin = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    }
    record = { key, scene: p.scene, field };
    return field;
  }

  /** The drawn row of `cell` of node `id`, and the cell's box in it. */
  function cellBox(
    p: Picture,
    id: Id,
    cell: Cell
  ): { row: RowBox; box: Rect } | null {
    const row = p
      .rows(id)
      .find(r => r.compartment === cell.compartment && r.row === cell.row);
    const box = row?.cells[cell.column];
    return row && box ? { row, box } : null;
  }

  /** The cells of `cell`'s row as the row commands read them, as many as
   *  the compartment has columns, and which of them the cell is. A list
   *  row is drawn as one cell, its words, but has the cells its reading
   *  gives it (`Picture.rows`), as an entity's key, name, type and
   *  comment, its words being its name. */
  function cellsOf(id: Id, cell: Cell): { cells: string[]; at: number } | null {
    const d = doc();
    const node = lookup(d, id)?.el as DiagramNode | undefined;
    const rs = node?.compartments?.[cell.compartment];
    if (rs?.[cell.row] === undefined) return null;
    const read = readRows(rs, d.kind);
    const cells = [...(read.cells[cell.row] ?? [])];
    while (cells.length < read.columns.length) cells.push('');
    return { cells, at: Math.min(cell.column, cells.length - 1) };
  }

  /** The text of `cell` as it would be drawn holding `value`. */
  function cellBlock(id: Id, cell: Cell, value: string): TextBlock | undefined {
    const d = doc();
    const node = lookup(d, id)?.el as DiagramNode | undefined;
    const now = cellsOf(id, cell);
    if (!node?.compartments || !now) return;
    const read = readRows(node.compartments[cell.compartment] ?? [], d.kind);
    const all = read.cells.map(r => [...r]);
    const cells = now.cells.map((c, i) => (i === now.at ? value : c));
    all[cell.row] = cells;
    // Written as the row command writes it: a list the cells make a
    // table is drawn as one.
    const table =
      read.form === 'table' || writeRows([cells]).some(r => r.includes('\t'));
    const compartments = node.compartments.map((rs, i) =>
      i === cell.compartment ? writeRows(all, table ? 'table' : 'list') : rs
    );
    const row = ctx.measureNode({ ...node, compartments })?.text.compartments?.[
      cell.compartment
    ]?.rows[cell.row];
    return row?.[cell.column] ?? row?.[0];
  }

  /** The drawn text of `cell`: the node's item and the places in it of
   *  the cell's lines, found by where each line starts. */
  function drawnCell(
    p: Picture,
    id: Id,
    cell: Cell
  ): { index: number; at: number[] } | null {
    const found = cellBox(p, id, cell);
    const index = p.scene.items.findIndex(
      it => it.id === id && it.part === 'node'
    );
    const item = p.scene.items[index];
    if (!found || !item) return null;
    const { row, box } = found;
    const at: number[] = [];
    // A cell with no room holds no words, though others start where it is.
    if (box.w <= 0) return { index, at };
    item.elements.forEach((el, i) => {
      if (el.type !== 'text') return;
      if (el.y < row.box.y || el.y > row.box.y + row.box.h) return;
      const x = Math.abs(el.x - box.x) < 0.5;
      if (x || Math.abs(el.x - box.x - box.w) < 0.5) at.push(i);
    });
    return { index, at };
  }

  /** Where the text of `cell` is laid out while `value` is typed: over
   *  the cell's drawn box, in its font and on its side, and wider only
   *  when the text is. */
  function cellPlaced(id: Id, cell: Cell, value: string): Placed | null {
    const p = ctx.picture();
    const found = p && cellBox(p, id, cell);
    const b = cellBlock(id, cell, value);
    if (!p || !found || !b) return null;
    const { box, row } = found;
    const d = drawnCell(p, id, cell);
    const item = p.scene.items[d?.index ?? -1];
    const t = item?.elements[d?.at[0] ?? -1];
    const text = t?.type === 'text' ? t : undefined;
    const side = text
      ? sideOf(text.textAnchor, text.direction === 'rtl')
      : b.rtl
        ? 'right'
        : 'left';
    const align = side === 'center' ? 'left' : side;
    // A column no row fills has no room: its field is still one to type in.
    const w = Math.max(box.w, b.w + 1, box.w > 0 ? 0 : b.font.size * 2);
    return {
      x: align === 'right' ? box.x + box.w : box.x,
      top: row.box.y,
      align,
      block: {
        ...b,
        w: w - 1,
        font: { ...b.font, weight: text?.fontWeight ?? b.font.weight },
      },
      color: text?.fill ?? INK,
      family: text?.fontFamily ?? null,
    };
  }

  /** The name of the field over `cell`. */
  function cellName(p: Picture, id: Id, cell: Cell): string {
    const d = doc();
    const node = lookup(d, id)?.el as DiagramNode | undefined;
    let place = cell.row + 1;
    for (let c = 0; c < cell.compartment; c++)
      place += node?.compartments?.[c]?.length ?? 0;
    const cells = cellBox(p, id, cell)?.row.cells.length ?? 1;
    return ctx.labels().editCell(place, cell.column + 1, cells, nameOf(d, id));
  }

  /** Opens the field over `cell` of node `id`, with `typed` in place of
   *  its words when a key started it; true when it did. A locked node, or
   *  an editor that is read only, opens nothing and says so. The row
   *  stays selected while it is typed in. */
  function startCell(id: Id, cell: Cell, typed: string | null): boolean {
    const p = ctx.picture();
    if (!p || open) return false;
    const st = ctx.store.getState();
    if (!ctx.allows('editText') || lockedBy(st.doc, id) !== undefined) {
      ctx.announce(ctx.labels().cellClosed);
      return false;
    }
    if (!ctx.text.editable(id)) return false;
    const read = cellsOf(id, cell);
    const value = typed ?? read?.cells[read.at] ?? '';
    const at = read && cellPlaced(id, cell, value);
    if (!read || !at) return false;
    pending = null;
    const row = st.row;
    if (
      st.selection.join() !== id ||
      row?.id !== id ||
      row.compartment !== cell.compartment ||
      row.row !== cell.row ||
      row.column !== cell.column
    )
      ctx.store.select([id], {
        entered: st.entered,
        row: { id, ...cell },
      });
    const original = read.cells[read.at] ?? '';
    open = {
      id,
      kind: 'node',
      part: 'cell',
      original,
      initial: value,
      value,
      runs: undefined,
      originalRuns: undefined,
      selection: [typed === null ? 0 : value.length, value.length],
      revision: 0,
      undo: [],
      redo: [],
      typedAt: 0,
      serial: ++serial,
      name: cellName(p, id, cell),
      edit: null,
      fixedH: null,
      at,
      backing: nodeFill(p, id),
      added: false,
      toolBack: false,
      cell,
    };
    record = null;
    ctx.announce(ctx.labels().cellOpened(open.name));
    ctx.changed();
    return true;
  }

  /** The fill of node `id` as drawn, behind a cell's field, so text wider
   *  than its cell is read over the box and not over the cells beside. */
  function nodeFill(p: Picture, id: Id): string | null {
    const item = p.scene.items.find(it => it.id === id && it.part === 'node');
    // The first filled path, the shape's own body, inside its group.
    const fillOf = (els: SceneElement[]): string | null => {
      for (const el of ownElements(els)) {
        if (el.type === 'g') {
          const inner = fillOf(el.children);
          if (inner) return inner;
        } else if (el.type === 'path' && el.fill && el.fill !== 'none')
          // A gradient as its first stop, the colour after its reference.
          return el.fill.replace(/^url\([^)]*\)\s*/, '') || null;
      }
      return null;
    };
    return fillOf(item?.elements ?? []);
  }

  /** From the cell just written, opens the next cell (`way` 1) or the one
   *  before (-1): on along the row, then to the next or previous row.
   *  Past the last cell of the last row a row is added after it, and its
   *  first cell opens once it is drawn. True when a field opens or will. */
  function nextCell(id: Id, from: Cell, way: 1 | -1): boolean {
    const p = ctx.picture();
    if (!p) return false;
    const rows = p.rows(id);
    const i = rows.findIndex(
      r => r.compartment === from.compartment && r.row === from.row
    );
    const row = rows[i];
    if (!row) return false;
    const column = from.column + way;
    if (column >= 0 && column < row.cells.length)
      return startCell(id, { ...from, column }, null);
    const next = rows[i + way];
    if (next)
      return startCell(
        id,
        {
          compartment: next.compartment,
          row: next.row,
          column: way > 0 ? 0 : next.cells.length - 1,
        },
        null
      );
    if (way < 0) return false;
    const before = doc();
    ctx.store.run(addRow, {
      id,
      compartment: row.compartment,
      row: row.row,
      cells: [],
    });
    const added = ctx.store.getState().row;
    if (doc() === before || added?.id !== id) return false;
    waitingCell = {
      id,
      cell: { compartment: added.compartment, row: added.row, column: 0 },
    };
    return true;
  }

  /** What happens in the field over a cell, where it differs from a
   *  label's: plain text only, no looks and no new lines, and Tab and
   *  Shift+Tab write the cell and go on to the next or previous one.
   *  Null leaves the event to what every field does. */
  function cellField(
    o: Open,
    cell: Cell,
    event: FieldEvent
  ): FieldReply | null {
    if (event.type === 'style' || event.type === 'unstyle') return 'handled';
    // Pasted text goes in as it is, its looks left behind.
    if (event.type === 'paste') return 'pass';
    if (event.type === 'input') {
      if (event.value !== o.value) {
        o.value = event.value;
        ctx.changed();
      }
      return 'pass';
    }
    if (event.type !== 'key' || event.composing) return null;
    // The field's own undo is the browser's, and a chord for a look does
    // nothing in a cell.
    if (stepKey(event)) return 'pass';
    if (runKey(event)) return 'handled';
    if (event.key === 'Tab' && !event.alt && !event.mod) {
      finish(true);
      if (!nextCell(o.id, cell, event.shift ? -1 : 1))
        ctx.element.focus({ preventScroll: true });
      return 'handled';
    }
    if (event.key === 'Enter' && (event.shift || event.alt || event.mod))
      return 'handled';
    return null;
  }

  /** What of `id` a field could edit now: nothing while one is open, or
   *  when its text cannot be edited where it is drawn. */
  function editable(id: Id): { kind: Kind; part: Part } | null {
    const p = ctx.picture();
    if (!p || open || !ctx.allows('editText')) return null;
    if (!ctx.text.editable(id)) return null;
    return editablePart(ctx.store.getState().doc, p, id);
  }

  /** Starts editing the text of `id`, with `typed` in place of it when a
   *  key started it; true when it did. `edit` is the live edit the node
   *  was just added in, which the field then grows it in. */
  function start(
    id: Id,
    typed: string | null,
    given: { edit?: LiveEdit; toolBack?: boolean } = {}
  ): boolean {
    const p = ctx.picture();
    const st = ctx.store.getState();
    const can = editable(id);
    if (!p || !can || (typed !== null && can.kind !== 'node')) return false;
    pending = null;
    if (st.selection.join() !== id)
      ctx.store.select([id], { entered: st.entered });
    const el = lookup(st.doc, id)?.el as DiagramNode;
    const original = el.label ?? '';
    const node = can.kind === 'node' ? el : null;
    const block = drawnBlock(p, id, can.part);
    const d = drawn(p, id, can.part, block) ?? unwritten(p, el, can.kind);
    const b = block ?? blockOf({ id, ...can, value: '', edit: null }, p);
    if (!b) return false;
    const framed = p.scene.items.find(
      it => it.id === id && it.part === 'frame'
    );
    // Its own first element, past the copies that draw its shadow.
    const frame = framed && ownElements(framed.elements)[0];
    const runs =
      typed === null || typed === undefined
        ? (el as { labelRuns?: TextRun[] }).labelRuns
        : undefined;
    const o: Open = {
      id,
      ...can,
      original,
      initial: typed ?? original,
      value: typed ?? original,
      runs,
      originalRuns: runs,
      selection: [
        typed === null || typed === undefined ? 0 : typed.length,
        (typed ?? original).length,
      ],
      revision: 0,
      undo: [],
      redo: [],
      typedAt: 0,
      serial: ++serial,
      name: fieldName(st.doc, id, ctx.labels()),
      // A stack member grows by layout, which moves what follows it, and a
      // region member by its region's rule: its text is written when the
      // edit ends and the stack or region seated again.
      // One just added is typed into the edit it was added in, and the
      // stack is seated when that edit ends.
      edit:
        node && (given.edit || !isSeated(st.doc, id))
          ? (given.edit ?? ctx.edit())
          : null,
      fixedH: node?.w !== undefined && node.h !== undefined ? node.h : null,
      at: d?.at ?? fresh(p, id, can.kind, b),
      backing: d?.backing ?? (frame?.type === 'path' ? frame.fill : null),
      added: given.edit !== undefined && node !== null,
      toolBack: given.toolBack === true,
      cell: null,
    };
    open = o;
    record = null;
    // A fixed size that does not hold the whole text grows at once, so
    // nothing is cut while it is edited.
    if (o.edit) write(o);
    ctx.announce(ctx.labels().fieldOpened(o.name));
    ctx.changed();
    return true;
  }

  /** Whether `node` is a text element with no words, which goes when its
   *  first edit ends. */
  function emptyText(id: Id, value?: string): boolean {
    const node = lookup(doc(), id)?.el as DiagramNode | undefined;
    return (
      node?.shape === TEXT_SHAPE && (value ?? node.label ?? '').trim() === ''
    );
  }

  /** Ends the edit `id` was added in, keeping it; a stack or region
   *  member is then seated from the document, which a live edit does not
   *  do. */
  function commitAdded(edit: LiveEdit, id: Id): void {
    edit.commit();
    if (isSeated(doc(), id)) ctx.drawFromDocument();
  }

  /** Gives the pointer back to select after the text tool's edit. */
  function toolBack(back: boolean): void {
    if (back && ctx.tool() === TEXT_TOOL) ctx.setTool('select');
  }

  /** Ends the edit a node was added in before its field opened: kept,
   *  unless it is a text element with no words. */
  function letGo(): void {
    const w = waiting;
    if (!w) return;
    waiting = null;
    if (w.edit.open) {
      if (emptyText(w.id)) w.edit.cancel();
      else commitAdded(w.edit, w.id);
    }
    toolBack(w.toolBack);
  }

  /** Adds `node` with its top-left at `at`, inside a live edit its field
   *  will grow it in, and opens the field once the picture draws it. */
  function add(
    node: NodeContent,
    at: Point,
    back = false,
    index?: number
  ): Id | null {
    finish(true);
    letGo();
    const edit = ctx.edit();
    if (!edit) return null;
    const before = doc();
    edit.run(addNode, { node, at, ...(index === undefined ? {} : { index }) });
    const id = ctx.store.getState().selection[0];
    if (doc() === before || id === undefined || !lookup(doc(), id)) {
      edit.cancel();
      return null;
    }
    waiting = { id, edit, toolBack: back };
    // A frame's update draws only what moved: the new node is drawn by a
    // picture drawn again from the document, and its field opens then.
    ctx.drawFromDocument();
    return id;
  }

  /** The element whose text a press with the text tool edits. */
  function textOf(t: Target): Id | null {
    if (t.kind === 'element') return t.hit.id;
    if (t.kind === 'empty') return null;
    return t.id;
  }

  /** A click with the text tool: on something drawn, edits its text;
   *  inside a region whose rule places its members, adds what that rule
   *  makes there; on empty canvas or a frame's body, places a text
   *  element whose first line is where the pointer is, in that frame. */
  function click(input: PressInput): void {
    const back = !input.shift;
    const id = textOf(input.target);
    if (id !== null) {
      start(id, null, { toolBack: back });
      return;
    }
    if (!ctx.allows('editText')) return;
    // Inside a mind map, a sequence diagram or a host's layout it is what
    // that rule makes of it, its text field opened once it is drawn.
    const made = addInRegion(ctx, {}, input.at);
    if (made !== undefined) {
      if (made !== null) ctx.text.nameAdded(made);
      toolBack(back);
      return;
    }
    // Where the words of a one-line text element start, from its corner:
    // the field's caret is then where the pointer was.
    const one = ctx.measureNode({ id: '', shape: TEXT_SHAPE, label: 'x' });
    const h = one?.size.h ?? 0;
    const pad = one ? Math.max(0, (h - one.text.label.h) / 2) : 0;
    const t = input.target;
    const frame = t.kind === 'empty' ? t.frame : undefined;
    // In a stack it takes the turn under the pointer and no place.
    const p = ctx.picture();
    const found = frame === undefined ? undefined : lookup(doc(), frame);
    const gap =
      p &&
      frame !== undefined &&
      found?.kind === 'group' &&
      found.el.layout?.name === 'stack'
        ? gapAt(p, doc(), frame, input.at)
        : null;
    add(
      { shape: TEXT_SHAPE, ...(frame === undefined ? {} : { group: frame }) },
      { x: Math.round(input.at.x - pad), y: Math.round(input.at.y - h / 2) },
      back,
      gap?.index
    );
  }

  /** Writes the text into a live edit, growing a fixed size to hold it. */
  function write(o: Open): void {
    const edit = o.edit;
    if (!edit?.open) return;
    const drawn = ctx.picture()?.node(o.id);
    edit.run(relabel, { id: o.id, label: o.value, runs: o.runs ?? null });
    const node = lookup(doc(), o.id)?.el as DiagramNode | undefined;
    if (o.fixedH !== null && node) {
      // The height it was given while the text fits it, else the height
      // the text needs at its width; cut text reads differently.
      const { h: _h, ...free } = node;
      const need = ctx.measureNode(free);
      const kept = ctx.measureNode({ ...node, h: o.fixedH });
      const lines = (m: typeof kept) => m?.text.label.lines.join('\n');
      const h =
        lines(need) === lines(kept)
          ? o.fixedH
          : Math.ceil(Math.max(o.fixedH, need?.size.h ?? 0));
      if (need && h !== node.h) edit.run(patch, { id: o.id, set: { h } });
    }
    if (drawn?.angle) holdTurned(edit, o.id, drawn);
    ctx.drawNow();
    ctx.schedule();
  }

  /** A turned node that grew as it was typed into keeps its own top left
   *  corner where it is drawn, as an upright one keeps its place, so it
   *  never creeps across the page: its place is written again for its
   *  new size (`resizedAbout`). `drawn` is its box before the text
   *  changed. */
  function holdTurned(edit: LiveEdit, id: Id, drawn: NodeBox): void {
    const node = lookup(doc(), id)?.el as DiagramNode | undefined;
    if (node?.x === undefined || node.y === undefined) return;
    const size = ctx.measureNode(node)?.size;
    const w = node.w ?? size?.w;
    const h = node.h ?? size?.h;
    if (w === undefined || h === undefined) return;
    if (w === drawn.w && h === drawn.h) return;
    const from = { x: node.x, y: node.y, w: drawn.w, h: drawn.h };
    const now = resizedAbout(
      { ...from, angle: drawn.angle },
      { x: 0, y: 0, w, h }
    );
    if (now.x !== node.x || now.y !== node.y)
      edit.run(patch, { id, set: { x: now.x, y: now.y } });
  }

  /** The field's text and runs, as the editing functions take them. */
  function rich(o: Open): RichText {
    return { text: o.value, runs: o.runs };
  }

  /** Keeps where the field is now as a step to go back to. */
  function remember(o: Open): void {
    o.undo.push({
      value: o.value,
      runs: o.runs,
      selection: [o.selection[0], o.selection[1]],
    });
    if (o.undo.length > FIELD_STEPS) o.undo.shift();
    o.redo = [];
  }

  /** The session changed the field's text or looks itself: the field is
   *  told to draw them again, a live node grows to them, and a typing
   *  burst ends. */
  function revised(o: Open): void {
    o.revision++;
    o.typedAt = 0;
    if (o.edit) write(o);
    record = null;
    ctx.changed();
  }

  /** Sets the field to `next`, kept as a step, when its looks or text
   *  differ; true when they did. */
  function change(
    o: Open,
    next: RichText,
    selection: [number, number] = o.selection
  ): boolean {
    if (
      next.text === o.value &&
      JSON.stringify(next.runs) === JSON.stringify(o.runs)
    )
      return false;
    remember(o);
    o.value = next.text;
    o.runs = next.runs;
    o.selection = selection;
    revised(o);
    return true;
  }

  /** A chord of the field turns a look on over the selection, or off
   *  where every character there has it; Mod+\\ clears every look. */
  function restyle(o: Open, look: keyof RunStyle | 'clear'): void {
    const [from, to] = o.selection;
    if (from === to) return;
    const value = rich(o);
    if (look === 'clear') {
      change(o, clearRunStyle(value, from, to));
      return;
    }
    const over = runStyleOver(value, from, to);
    const on =
      look === 'fontWeight'
        ? (over.style.fontWeight ?? 0) >= 600
        : over.style[look] === true;
    change(
      o,
      on
        ? clearRunStyle(value, from, to, [look])
        : setRunStyle(value, from, to, {
            [look]: look === 'fontWeight' ? 700 : true,
          })
    );
  }

  /** Goes back or forward one of the field's own steps. */
  function step(o: Open, way: 'undo' | 'redo'): void {
    const from = way === 'undo' ? o.undo : o.redo;
    const to = way === 'undo' ? o.redo : o.undo;
    const back = from.pop();
    if (!back) return;
    to.push({
      value: o.value,
      runs: o.runs,
      selection: [o.selection[0], o.selection[1]],
    });
    o.value = back.value;
    o.runs = back.runs;
    o.selection = back.selection;
    revised(o);
  }

  /** Pasted HTML with looks the label can hold, placed over the
   *  selection; false when it has none, so the field pastes the text. */
  function pasteLooks(o: Open, html: string | undefined): boolean {
    const runs = html ? runsFromHtml(html) : null;
    if (!runs) return false;
    const [from, to] = o.selection;
    const next = replaceText(rich(o), from, to, runs);
    if (next.text.length > LIMITS.textLength) return false;
    let n = 0;
    for (const r of runs) n += r.text.length;
    const at = Math.min(from, to) + n;
    return change(o, next, [at, at]);
  }

  /** Ends the edit, keeping the text or not. */
  function finish(keep: boolean): void {
    const o = open;
    if (!o) return;
    open = null;
    record = null;
    const l = ctx.labels();
    if (o.cell) {
      // One cell is one undo step, written as the panel writes it.
      const read = keep && o.value !== o.original && cellsOf(o.id, o.cell);
      const before = doc();
      if (read) {
        pending = {
          id: o.id,
          part: o.part,
          picture: ctx.picture(),
          cell: o.cell,
        };
        ctx.store.run(setRow, {
          id: o.id,
          compartment: o.cell.compartment,
          row: o.cell.row,
          cells: read.cells.map((c, i) => (i === read.at ? o.value : c)),
        });
        if (doc() === before) pending = null;
      }
      ctx.announce(
        doc() !== before
          ? l.fieldSaved
          : keep
            ? l.fieldUnchanged
            : l.fieldCanceled
      );
      ctx.changed();
      return;
    }
    if (o.added && o.edit) {
      // What was just added is kept with what was typed, Escape or not;
      // a text element left with no words goes, leaving no step.
      const gone = emptyText(o.id, o.value);
      if (gone) o.edit.cancel();
      else commitAdded(o.edit, o.id);
      ctx.announce(gone ? l.fieldCanceled : l.fieldSaved);
      toolBack(o.toolBack);
      ctx.changed();
      return;
    }
    const changed =
      keep &&
      (o.value !== o.original ||
        JSON.stringify(o.runs) !== JSON.stringify(o.originalRuns));
    if (o.edit) {
      if (changed) o.edit.commit();
      else o.edit.cancel();
    } else if (changed) {
      pending = { id: o.id, part: o.part, picture: ctx.picture() };
      ctx.store.run(relabel, {
        id: o.id,
        label: o.value,
        runs: o.runs ?? null,
      });
    }
    ctx.announce(
      changed ? l.fieldSaved : keep ? l.fieldUnchanged : l.fieldCanceled
    );
    toolBack(o.toolBack);
    ctx.changed();
  }

  /** The scene without the text the field shows. */
  function hide(scene: Scene, id: Id, part: Part, cell?: Cell): Scene {
    const p = ctx.picture() as Picture;
    if (cell) {
      const d = drawnCell(p, id, cell);
      const item = scene.items[d?.index ?? -1];
      if (!d?.at.length || !item || item !== p.scene.items[d.index])
        return scene;
      const gone = new Set(d.at);
      const items = scene.items.slice();
      items[d.index] = {
        ...item,
        elements: item.elements.filter((_, i) => !gone.has(i)),
      };
      return { ...scene, items };
    }
    const d = drawn(p, id, part, drawnBlock(p, id, part));
    const item = scene.items[d?.index ?? -1];
    if (!d?.run || !item || item !== p.scene.items[d.index]) return scene;
    // An edge label's backing goes with its text; a frame title's item is
    // its backing and its text.
    const elements = part === 'frame-title' ? [] : item.elements.slice();
    const from = part === 'edge-label' ? d.run.at - 1 : d.run.at;
    elements.splice(from, d.run.at + d.run.count - from);
    const items = scene.items.slice();
    items[d.index] = { ...item, elements };
    return { ...scene, items };
  }

  /** The frame whose title strip is under `at`, when the press hit
   *  nothing (or only that frame's border): the innermost, by the
   *  smallest box. */
  function stripUnder(at: Point, t: Target): Id | undefined {
    const p = ctx.picture();
    if (!p) return;
    // Open canvas, a frame's own border, or a backdrop drawn beneath the
    // frames (one that is not inside the frame, which would be above it).
    let on: Id | null = null;
    let under: Id | null = null;
    if (t.kind === 'element') {
      const hit = lookup(doc(), t.hit.id)?.el as DiagramNode | undefined;
      if (t.hit.part === 'frame') on = t.hit.id;
      else if (t.hit.part === 'node' && hit?.backdrop === true)
        under = t.hit.id;
      else return;
    } else if (t.kind !== 'empty') return;
    const inset = (ctx.theme ?? DEFAULT_THEME).frame.titleInset;
    let best: Id | undefined;
    let area = Infinity;
    for (const g of p.geometry.groups) {
      if (on !== null && g.id !== on) continue;
      const found = lookup(doc(), g.id);
      if (found?.kind !== 'group' || found.el.frame === false) continue;
      if (under !== null && ancestors(doc(), under).includes(g.id)) continue;
      const h =
        drawnBlock(p, g.id, 'frame-title')?.h ??
        blockOf({ id: g.id, kind: 'group', value: '', edit: null }, p)?.h;
      if (h === undefined) continue;
      const r = titleStrip(g, h, inset);
      const inside =
        at.x >= r.x && at.x <= r.x + r.w && at.y >= r.y && at.y <= r.y + r.h;
      if (inside && g.w * g.h < area) {
        best = g.id;
        area = g.w * g.h;
      }
    }
    return best;
  }

  /** The text of an element as it is drawn now. */
  function drawnBlock(p: Picture, id: Id, part: Part): TextBlock | undefined {
    const m = p.measured;
    if (part === 'node') return m.nodes.find(t => t.id === id)?.label;
    if (part === 'edge-label') return m.edges.find(t => t.id === id)?.label;
    return m.groups.find(t => t.id === id)?.title;
  }

  return {
    open: (id, typed) => start(id, typed ?? null),
    inCell: () => open?.cell != null,
    add: (node, at, index) => add(node, at, false, index),
    types() {
      const st = ctx.store.getState();
      // An empty document whose kind says what adding runs: a typed
      // character adds its first node.
      if (addsFirst(ctx)) return true;
      const sel = st.selection;
      return sel.length === 1 && editable(sel[0] as Id)?.kind === 'node';
    },
    press(input) {
      // A press anywhere on the canvas ends the edit first, keeping what
      // was typed, and then is what it would have been.
      finish(true);
      letGo();
      waitingCell = null;
      if (input.tool !== TEXT_TOOL) return false;
      pressed = input;
      return true;
    },
    end(_input, moved) {
      const p = pressed;
      pressed = null;
      // A drag with the text tool places nothing.
      if (p && !moved) click(p);
    },
    cancel() {
      pressed = null;
    },
    shown() {
      const wc = waitingCell;
      const p = ctx.picture();
      if (wc && p && cellBox(p, wc.id, wc.cell)) {
        waitingCell = null;
        if (!startCell(wc.id, wc.cell, null))
          ctx.element.focus({ preventScroll: true });
      }
      const w = waiting;
      if (!w) return;
      if (!w.edit.open) {
        waiting = null;
        return;
      }
      if (!ctx.picture()?.node(w.id)) return;
      waiting = null;
      if (!start(w.id, null, { edit: w.edit, toolBack: w.toolBack })) {
        // Its text cannot be edited here: the node stays, as placing it
        // with no field would leave it, but a text element with no words
        // does not.
        waiting = w;
        letGo();
      }
    },
    cursor() {
      return ctx.tool() === TEXT_TOOL && !open ? ctx.feel().cursors.text : null;
    },
    doubleClick(input) {
      const t = input.target;
      if (input.tool !== 'select') return false;
      const strip = stripUnder(input.at, t);
      if (strip !== undefined) return start(strip, null);
      if (t.kind !== 'element') return false;
      // On a row of a box whose row is selected: the cell under the
      // pointer, or the row's first.
      const row = ctx.store.getState().row;
      if (row?.id === t.hit.id && t.hit.part === 'node') {
        const at = ctx.rowAt(row.id, input.at);
        if (at)
          return startCell(
            row.id,
            {
              compartment: at.compartment,
              row: at.row,
              column: at.column ?? 0,
            },
            null
          );
        if (!ctx.allows('editText') || lockedBy(doc(), row.id) !== undefined)
          return startCell(row.id, row as Cell, null);
      }
      // Only what a click selects as itself: a double click on a member of
      // a group that is not drawn enters the group instead.
      const sel = ctx.store.getState().selection;
      return (
        t.hit.part !== 'frame' &&
        sel.length === 1 &&
        sel[0] === t.hit.id &&
        start(t.hit.id, null)
      );
    },
    key(e, down) {
      if (down && !open && e.key === 'Escape' && ctx.tool() === TEXT_TOOL) {
        // Escape gives the pointer back to select, as it does for the
        // other tools.
        e.preventDefault();
        ctx.setTool('select');
        return true;
      }
      const st = ctx.store.getState();
      const sel = st.selection;
      if (!down || open || sel.length !== 1 || ctx.bound(e)) return false;
      const plain = !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey);
      // With a row selected, F2 opens its cell (the one clicked, else the
      // first) and a typed character starts its first cell.
      const row = st.row;
      if (row !== null) {
        const cell = { compartment: row.compartment, row: row.row };
        const ok =
          plain && e.key === 'F2'
            ? startCell(row.id, { ...cell, column: row.column ?? 0 }, null)
            : typesCharacter(e) &&
              startCell(row.id, { ...cell, column: 0 }, e.key);
        if (ok) e.preventDefault();
        return ok;
      }
      const id = sel[0] as Id;
      const ok =
        plain && (e.key === 'Enter' || e.key === 'F2')
          ? start(id, null)
          : typesCharacter(e) && start(id, e.key);
      if (ok) e.preventDefault();
      return ok;
    },
    field(event): FieldReply | null {
      const o = open;
      if (!o) return null;
      const cellReply = o.cell && cellField(o, o.cell, event);
      if (cellReply) return cellReply;
      if (event.type === 'select') {
        if (event.from !== o.selection[0] || event.to !== o.selection[1]) {
          o.selection = [event.from, event.to];
          ctx.changed();
        }
        return 'pass';
      }
      if (event.type === 'input') {
        const runs =
          event.runs === undefined
            ? o.runs && refitRuns(o.runs, event.value)
            : event.runs
              ? refitRuns(event.runs, event.value)
              : undefined;
        if (
          event.value !== o.value ||
          JSON.stringify(runs) !== JSON.stringify(o.runs)
        ) {
          // A pause in typing starts a step of its own.
          const now = Date.now();
          if (now - o.typedAt > TYPING_PAUSE) remember(o);
          o.typedAt = now;
          // the looks stay on what is left, new text taking the look
          // before it, as the ops keep them
          o.runs = runs;
          o.value = event.value;
          if (o.edit) write(o);
          ctx.changed();
        }
        return 'pass';
      }
      if (event.type === 'style') {
        const [from, to] = o.selection;
        const { link, ...rest } = event.style;
        const style =
          link === undefined || isUsableLink(link.trim())
            ? link === undefined
              ? rest
              : { ...rest, link: link.trim() }
            : rest;
        if (from === to || Object.keys(style).length === 0) return 'pass';
        return change(o, setRunStyle(rich(o), from, to, style))
          ? 'handled'
          : 'pass';
      }
      if (event.type === 'unstyle') {
        const [from, to] = o.selection;
        if (from === to) return 'pass';
        return change(o, clearRunStyle(rich(o), from, to, event.keys))
          ? 'handled'
          : 'pass';
      }
      if (event.type === 'paste')
        return pasteLooks(o, event.html) ? 'handled' : 'pass';
      if (event.type === 'blur') {
        finish(true);
        return 'pass';
      }
      const look = runKey(event);
      if (look === 'link')
        return o.selection[0] === o.selection[1] ? 'handled' : 'link';
      if (look) {
        restyle(o, look);
        return 'handled';
      }
      // Once the session has changed the field itself, its steps are the
      // session's: the browser's own undo no longer knows the text.
      const back = stepKey(event);
      if (back && o.revision > 0) {
        step(o, back);
        return 'handled';
      }
      const does = fieldKey(event);
      if (does === 'pass' || does === 'newline') return does;
      finish(does === 'commit');
      // The canvas has the keys again, so the next key is a shortcut.
      ctx.element.focus({ preventScroll: true });
      return 'handled';
    },
    overlay() {
      const o = open;
      // An edit ended from outside (a load, the host) lets the field go.
      if (o && ((o.edit && !o.edit.open) || !lookup(doc(), o.id))) open = null;
      const field = open && fieldOf(open);
      return field ? { field } : null;
    },
    scene(scene) {
      const p = ctx.picture();
      if (pending && p !== pending.picture) pending = null;
      const what = open ?? pending;
      if (!what || !p) return scene;
      const cell = what.cell;
      const key = `${what.id}|${what.part}|${open?.serial}|${cell ? `${cell.compartment}.${cell.row}.${cell.column}` : ''}`;
      if (shown?.from !== scene || shown.key !== key)
        shown = {
          from: scene,
          key,
          scene: hide(scene, what.id, what.part, cell ?? undefined),
        };
      return shown.scene;
    },
  };
};
