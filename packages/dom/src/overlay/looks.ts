// The library's look of every overlay: a function from an item to the
// records that draw it, with no DOM and no framework. Drawn in the
// diagram's own units inside the transformed group; strokes do not scale,
// and gaps are divided by the zoom, so they look the same at every zoom.
// Colours come from the theme's variables only.
//
// Every record an item's look starts with says which overlay it is of
// (`data-drawsmith-overlay`) and its state in words
// (`data-drawsmith-state`), and carries the library's class first, so a
// page's CSS restyles it and a host's class is added after.

import type { Point, Rect } from '@drawsmith/core';
import { fmt, rotatedCorners } from '@drawsmith/core/svg';
import type { Outline, Overlay } from '../session/overlay';
import type { OverlayName } from '../session/overlays';
import { REGION_CHIP } from '../session/region-chip';
import type { SnapGuide } from '../snap';
import type { LookName, OverlayItems } from './items';
import type {
  OverlayCircle,
  OverlayLine,
  OverlayPath,
  OverlayRecord,
  OverlayRect,
} from './records';

/** A look: what one item of an overlay is drawn with. `overlay` is the
 *  whole overlay the item is of, for its `feel`, its zoom and whether the
 *  last pointer was a finger. */
export type Look<Item> = (
  item: Item,
  overlay: Overlay
) => readonly OverlayRecord[];

/** A look for every overlay drawn from records, by the overlay's name. */
export type Looks = {
  readonly [K in LookName]: Look<OverlayItems[K]>;
};

/** The words that hold, a space apart; undefined when none does. */
export function stateWords(
  ...said: (string | false | undefined)[]
): string | undefined {
  return said.filter(Boolean).join(' ') || undefined;
}

/** A line through `points`, as path data. */
function through(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('');
}

/** The zoom handles are drawn at: smaller after a finger, so they are
 *  drawn larger on screen. */
export function handleZoom(overlay: Overlay): number {
  return overlay.touch ? overlay.zoom / overlay.feel.touch.scale : overlay.zoom;
}

/** Room between an element and its outline, in screen pixels. */
const GAP = 4;
/** Width of a selection outline, in screen pixels. */
const STROKE = 1.5;
/** Width of the band drawn along a selected edge, in screen pixels. */
const EDGE_BAND = 7;
/** Corner radius of an outline, in screen pixels. */
const RADIUS = 6;
/** Half the length of the ticks of a gap or size marker, in screen
 *  pixels. */
const TICK = 4;
/** How far outside a box its size marker is drawn at the least, in
 *  screen pixels: beyond the resize handles and the connection points of
 *  a selected node, so its ticks cross neither; further when the points
 *  stand further out. */
const SIZE_OFFSET = 32;
/** Radius of the ring where a long press took effect, in screen
 *  pixels. */
const HOLD_RADIUS = 22;
/** Room between an entered group's members and its outline, in screen
 *  pixels: wider than the selection's, so the two read apart. */
const ENTERED_GAP = 8;
/** Room between the selection outline and the focus ring round it, and
 *  the ring's width, in screen pixels. */
const RING_GAP = 3;
const RING = 2;
/** Side of the mark at a label placed by hand, in screen pixels. */
const LABEL_MARK = 7;
/** The radius of the ring on the end of other lines a dragged end lands
 *  on, in screen pixels: clear of the end handle drawn inside it. */
const MERGE_RING = 10;
/** The same for a finger, before handles are drawn larger for one: a
 *  ring that shows round a fingertip. */
const MERGE_RING_TOUCH = 18;
/** How much larger the connection point under the pointer is drawn. */
const HOT_PORT = 1.25;
/** Arrowhead of the edge being drawn, in canvas units: the default flow
 *  edge's solid triangle. */
const HEAD_LENGTH = 12;
const HEAD_HALF = 6;
/** Half the length of a mark along a side an end slides on, and of the
 *  bar and the mark that show how an end is held, in screen pixels. */
const SLIDE_TICK = 7;
const SIDE_BAR = 9;
const PLACE_TICK = 9;
/** Room between the pointer and its hint, and the hint's text size, in
 *  screen pixels. */
const HINT_GAP = 14;
const HINT_SIZE = 12;
/** How far a hint that keeps clear of a point stands from the pointer,
 *  in screen pixels. */
const HINT_AWAY = 24;

const SELECTION = 'var(--drawsmith-selection)';
const SURFACE = 'var(--drawsmith-surface)';
const NON_SCALING = 'non-scaling-stroke';

/** The `transform` that turns an outline with its node about the centre
 *  of its box; undefined when the node is not turned. */
function turnOf(o: Outline): string | undefined {
  if (o.type === 'edge' || !o.angle) return undefined;
  const { box } = o;
  return `rotate(${fmt(o.angle)} ${fmt(box.x + box.w / 2)} ${fmt(box.y + box.h / 2)})`;
}

/** One outline: a band along an edge, or a rounded box a little outside
 *  the element, fainter for the element under the pointer. */
function outlineRecord(
  outline: Outline,
  zoom: number,
  hover: boolean,
  of: OverlayName,
  className: string,
  state: string | undefined
): OverlayRecord {
  if (outline.type === 'edge')
    return {
      type: 'path',
      className,
      'data-drawsmith-overlay': of,
      'data-drawsmith-state': state,
      d: through(outline.points),
      fill: 'none',
      stroke: SELECTION,
      strokeOpacity: hover ? 0.18 : 0.3,
      strokeWidth: EDGE_BAND,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      vectorEffect: NON_SCALING,
    };
  const gap = GAP / zoom;
  const { box } = outline;
  return {
    type: 'rect',
    className,
    'data-drawsmith-overlay': of,
    'data-drawsmith-state': state,
    x: box.x - gap,
    y: box.y - gap,
    width: box.w + 2 * gap,
    height: box.h + 2 * gap,
    transform: turnOf(outline),
    rx: RADIUS / zoom,
    fill: 'none',
    stroke: SELECTION,
    strokeOpacity: hover ? 0.55 : 1,
    strokeWidth: STROKE,
    vectorEffect: NON_SCALING,
  };
}

/** The selection's outlines: round what is selected, fainter round what
 *  the pointer is over, dashed and further out round the group the
 *  selection is inside, and a heavier ring round what a walk by key
 *  reached. */
function selection(item: OverlayItems['selection']): readonly OverlayRecord[] {
  const { zoom } = item;
  if (item.entered) {
    if (item.type === 'edge') return [];
    const gap = ENTERED_GAP / zoom;
    const { box } = item;
    return [
      {
        type: 'rect',
        className: 'drawsmith-entered',
        'data-drawsmith-overlay': 'selection',
        'data-drawsmith-state': 'entered',
        'data-drawsmith-outline': item.id,
        x: box.x - gap,
        y: box.y - gap,
        width: box.w + 2 * gap,
        height: box.h + 2 * gap,
        rx: RADIUS / zoom,
        fill: 'none',
        stroke: SELECTION,
        strokeOpacity: 0.45,
        strokeWidth: 1,
        strokeDasharray: '4 3',
        vectorEffect: NON_SCALING,
      },
    ];
  }
  if (item.focused) {
    const marks = {
      className: 'drawsmith-focus',
      'data-drawsmith-overlay': 'selection',
      'data-drawsmith-state': 'focused',
      fill: 'none',
      stroke: SELECTION,
      strokeWidth: RING,
      vectorEffect: NON_SCALING,
    } as const;
    if (item.type === 'edge')
      return [
        {
          type: 'path',
          ...marks,
          d: through(item.points),
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
      ];
    const gap = (GAP + STROKE + RING_GAP) / zoom;
    const { box } = item;
    return [
      {
        type: 'rect',
        ...marks,
        x: box.x - gap,
        y: box.y - gap,
        width: box.w + 2 * gap,
        height: box.h + 2 * gap,
        transform: turnOf(item),
        rx: (RADIUS + RING_GAP) / zoom,
      },
    ];
  }
  const hover = item.hovered;
  return [
    outlineRecord(
      item,
      zoom,
      hover,
      'selection',
      'drawsmith-selection',
      hover ? 'hovered' : 'selected'
    ),
  ];
}

/** Many outlines at once: the same rounded boxes and edge bands, each
 *  kind one path, so selecting thousands of elements adds two elements to
 *  the page rather than thousands. Where two bands cross they are not
 *  drawn darker. */
export function manyOutlines(
  outlines: readonly Outline[],
  zoom: number
): OverlayPath[] {
  const gap = GAP / zoom;
  let boxes = '';
  let lines = '';
  for (const o of outlines) {
    if (o.type === 'edge') {
      o.points.forEach((p, i) => {
        lines += `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`;
      });
      continue;
    }
    const x0 = o.box.x - gap;
    const y0 = o.box.y - gap;
    const x1 = o.box.x + o.box.w + gap;
    const y1 = o.box.y + o.box.h + gap;
    if (o.angle) {
      // A turned box is its four corners, turned with it.
      const c = rotatedCorners({
        x: x0,
        y: y0,
        w: x1 - x0,
        h: y1 - y0,
        angle: o.angle,
      });
      boxes += `${c.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join('')}Z`;
      continue;
    }
    const r = Math.min(RADIUS / zoom, (x1 - x0) / 2, (y1 - y0) / 2);
    const a = `A${r} ${r} 0 0 1`;
    boxes +=
      `M${x0 + r} ${y0}H${x1 - r}${a} ${x1} ${y0 + r}V${y1 - r}` +
      `${a} ${x1 - r} ${y1}H${x0 + r}${a} ${x0} ${y1 - r}V${y0 + r}` +
      `${a} ${x0 + r} ${y0}Z`;
  }
  const out: OverlayPath[] = [];
  const marks = {
    className: 'drawsmith-selection',
    'data-drawsmith-overlay': 'selection',
    'data-drawsmith-state': 'selected',
  } as const;
  if (lines)
    out.push({
      type: 'path',
      key: 'lines',
      ...marks,
      d: lines,
      fill: 'none',
      stroke: SELECTION,
      strokeOpacity: 0.3,
      strokeWidth: EDGE_BAND,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      vectorEffect: NON_SCALING,
    });
  if (boxes)
    out.push({
      type: 'path',
      key: 'boxes',
      ...marks,
      d: boxes,
      fill: 'none',
      stroke: SELECTION,
      strokeWidth: STROKE,
      vectorEffect: NON_SCALING,
    });
  return out;
}

/** The selected row: a faint wash over its band, inside the box's
 *  outline, with a hairline under the selected cell when one is. */
function selectedRow(
  item: OverlayItems['selectedRow']
): readonly OverlayRecord[] {
  const { box, node, angle } = item;
  const transform = angle
    ? `rotate(${fmt(angle)} ${fmt(node.x + node.w / 2)} ${fmt(node.y + node.h / 2)})`
    : undefined;
  const marks = {
    'data-drawsmith-overlay': 'selectedRow',
    'data-drawsmith-state': item.cell ? 'cell' : undefined,
    'data-drawsmith-row': `${item.compartment} ${item.row}`,
    transform,
  } as const;
  const out: OverlayRecord[] = [
    {
      type: 'rect',
      className: 'drawsmith-selected-row',
      ...marks,
      x: box.x,
      y: box.y,
      width: box.w,
      height: box.h,
      fill: SELECTION,
      fillOpacity: 0.12,
      stroke: SELECTION,
      strokeOpacity: 0.5,
      strokeWidth: 1,
      vectorEffect: NON_SCALING,
    },
  ];
  const cell = item.cell;
  if (cell && cell.w > 0)
    out.push({
      type: 'line',
      className: 'drawsmith-selected-cell',
      ...marks,
      x1: cell.x,
      y1: cell.y + cell.h,
      x2: cell.x + cell.w,
      y2: cell.y + cell.h,
      stroke: SELECTION,
      strokeWidth: STROKE,
      vectorEffect: NON_SCALING,
    });
  return out;
}

/** The selection rectangle: a faint wash with a hairline round it. */
function marquee(item: OverlayItems['marquee']): readonly OverlayRecord[] {
  const { box } = item;
  return [
    {
      type: 'rect',
      className: 'drawsmith-marquee',
      'data-drawsmith-overlay': 'marquee',
      'data-drawsmith-state': undefined,
      x: box.x,
      y: box.y,
      width: box.w,
      height: box.h,
      fill: SELECTION,
      fillOpacity: 0.08,
      stroke: SELECTION,
      strokeWidth: 1,
      vectorEffect: NON_SCALING,
    },
  ];
}

/** How far outside a box a size marker is drawn, in screen pixels. */
export function sizeOffset(overlay: Overlay): number {
  const { connect } = overlay.feel;
  return Math.max(SIZE_OFFSET, connect.offset + connect.size / 2 + 8);
}

/** One guide as path data: a line where boxes line up, a marker across
 *  each of a run of equal gaps, or a marker along each side of one size,
 *  `out` beyond the box with ticks `t` long. Nothing for a type not
 *  known here. */
export function guidePath(guide: SnapGuide, t: number, out: number): string {
  const across = guide.axis === 'x';
  let d = '';
  if (guide.type === 'align')
    d += across
      ? `M${guide.at} ${guide.from}V${guide.to}`
      : `M${guide.from} ${guide.at}H${guide.to}`;
  else if (guide.type === 'gap')
    for (const g of guide.gaps)
      d += across
        ? `M${g.start} ${g.at}H${g.end}M${g.start} ${g.at - t}v${2 * t}M${g.end} ${g.at - t}v${2 * t}`
        : `M${g.at} ${g.start}V${g.end}M${g.at - t} ${g.start}h${2 * t}M${g.at - t} ${g.end}h${2 * t}`;
  else if (guide.type === 'size')
    for (const b of guide.boxes) {
      // Beyond the box's far edge, a tick at each end and the middle.
      const at = b.at + out;
      const ticks = [b.start, (b.start + b.end) / 2, b.end];
      d += across
        ? `M${b.start} ${at}H${b.end}${ticks.map(x => `M${x} ${at - t}v${2 * t}`).join('')}`
        : `M${at} ${b.start}V${b.end}${ticks.map(y => `M${at - t} ${y}h${2 * t}`).join('')}`;
    }
  return d;
}

/** A guide's path of type `type` through `d`. */
export function guideRecord(type: string, d: string, key: string): OverlayPath {
  return {
    type: 'path',
    key,
    className: undefined,
    'data-drawsmith-overlay': 'guides',
    'data-drawsmith-state': undefined,
    'data-drawsmith-guide': type,
    d,
    fill: 'none',
    stroke: 'var(--drawsmith-guide)',
    strokeWidth: 1,
    vectorEffect: NON_SCALING,
  };
}

/** One guide of a snap: a line where boxes line up, a marker across each
 *  of a run of equal gaps, or a marker along each side of one size. A
 *  guide of a type not known here draws nothing. */
function guides(
  item: OverlayItems['guides'],
  overlay: Overlay
): readonly OverlayRecord[] {
  const d = guidePath(item, TICK / item.zoom, sizeOffset(overlay) / item.zoom);
  return d ? [guideRecord(item.type, d, item.type)] : [];
}

/** The box round several selected elements that the handles resize
 *  together: one thin line through the middle of the handles, the
 *  same width on screen at every zoom. */
export function resizeBox(box: Rect, overlay: Overlay): OverlayRect {
  const o = overlay.feel.resize.offset / overlay.zoom;
  return {
    type: 'rect',
    className: 'drawsmith-resize-box',
    'data-drawsmith-overlay': 'resizeHandles',
    'data-drawsmith-state': undefined,
    x: box.x - o,
    y: box.y - o,
    width: box.w + 2 * o,
    height: box.h + 2 * o,
    fill: 'none',
    stroke: SELECTION,
    strokeWidth: 1,
    vectorEffect: NON_SCALING,
  };
}

/** A handle's state in words. */
function handleWords(
  item: { hovered: boolean; pressed: boolean; touch: boolean },
  ...more: (string | false | undefined)[]
): string | undefined {
  return stateWords(
    ...more,
    item.hovered && 'hovered',
    item.pressed && 'pressed',
    item.touch && 'touch'
  );
}

/** A resize handle: a small square, the same size on screen at every
 *  zoom, white with the selection colour round it, turned with a turned
 *  node. */
function resizeHandles(
  item: OverlayItems['resizeHandles'],
  overlay: Overlay
): readonly OverlayRecord[] {
  const zoom = handleZoom(overlay);
  const side = overlay.feel.resize.size / zoom;
  return [
    {
      type: 'rect',
      className: 'drawsmith-handle',
      'data-drawsmith-overlay': 'resizeHandles',
      'data-drawsmith-state': handleWords(item),
      'data-drawsmith-handle': item.handle,
      transform: item.angle
        ? `rotate(${item.angle} ${item.x} ${item.y})`
        : undefined,
      x: item.x - side / 2,
      y: item.y - side / 2,
      width: side,
      height: side,
      rx: 1.5 / zoom,
      fill: SURFACE,
      stroke: SELECTION,
      strokeWidth: 1.5,
      vectorEffect: NON_SCALING,
    },
  ];
}

/** The handle that turns the one selected node: a round handle, white
 *  with the selection colour round it as the resize handles are, and a
 *  thin line from it to the corner it stands off. */
function rotateHandle(
  item: OverlayItems['rotateHandle'],
  overlay: Overlay
): readonly OverlayRecord[] {
  const zoom = handleZoom(overlay);
  const r = overlay.feel.rotate.size / 2 / zoom;
  const dx = item.x - item.corner.x;
  const dy = item.y - item.corner.y;
  const len = Math.hypot(dx, dy) || 1;
  // From the selection outline's corner to the edge of the handle.
  const from = Math.min(len, GAP / zoom);
  const children: OverlayRecord[] = [];
  if (len > from + r)
    children.push({
      type: 'line',
      x1: item.corner.x + (dx / len) * from,
      y1: item.corner.y + (dy / len) * from,
      x2: item.x - (dx / len) * r,
      y2: item.y - (dy / len) * r,
      stroke: SELECTION,
      strokeWidth: 1,
      vectorEffect: NON_SCALING,
    });
  children.push({
    type: 'circle',
    'data-drawsmith-rotate': item.id,
    cx: item.x,
    cy: item.y,
    r,
    fill: SURFACE,
    stroke: SELECTION,
    strokeWidth: 1.5,
    vectorEffect: NON_SCALING,
  });
  return [
    {
      type: 'g',
      className: 'drawsmith-rotate',
      'data-drawsmith-overlay': 'rotateHandle',
      'data-drawsmith-state': handleWords(item),
      children,
    },
  ];
}

/** Half the length of the strokes of a kind handle's glyph, as a share
 *  of the handle's radius. */
const GLYPH = 0.5;

/** The way each arrow glyph points, as a turn of the one that points up:
 *  the cosine and the sine of the turn, clockwise. */
const ARROW_TURN: Readonly<Record<string, readonly [number, number]>> = {
  up: [1, 0],
  right: [0, 1],
  down: [-1, 0],
  left: [0, -1],
};

/** What is drawn in a kind's handle of `glyph` at `x`, `y`, its strokes
 *  `a` long from the middle: a plus, two short bars for a grip, and for
 *  an arrow one chevron pointing up, turned to point its way. */
function glyphPath(glyph: string, x: number, y: number, a: number): string {
  if (glyph === 'plus') return `M${x - a} ${y}H${x + a}M${x} ${y - a}V${y + a}`;
  const turn = ARROW_TURN[glyph];
  if (!turn)
    return `M${x - a / 2} ${y - a}V${y + a}M${x + a / 2} ${y - a}V${y + a}`;
  const [c, sn] = turn;
  // The chevron pointing up, about the middle, then turned.
  const at = (px: number, py: number) =>
    `${x + px * c - py * sn} ${y + px * sn + py * c}`;
  return `M${at(-a, a / 2)}L${at(0, -a / 2)}L${at(a, a / 2)}`;
}

/** A handle a diagram kind shows by one of its things: round, white with
 *  the selection colour round it as the other handles are, with a plus
 *  in a button, two short bars in a grip and a chevron in an arrow, and a
 *  ring round it while the keys are on it. */
function kindHandles(
  item: OverlayItems['kindHandles'],
  overlay: Overlay
): readonly OverlayRecord[] {
  const zoom = handleZoom(overlay);
  const r = overlay.feel.handle.size / 2 / zoom;
  const a = r * GLYPH;
  const { x, y } = item;
  const children: OverlayRecord[] = [];
  if (item.focused)
    children.push({
      type: 'circle',
      className: 'drawsmith-kind-handle-ring',
      cx: x,
      cy: y,
      r: r + RING_GAP / zoom,
      fill: 'none',
      stroke: SELECTION,
      strokeWidth: RING,
      vectorEffect: NON_SCALING,
    });
  children.push(
    {
      type: 'circle',
      cx: x,
      cy: y,
      r,
      fill: SURFACE,
      stroke: SELECTION,
      strokeWidth: 1.5,
      vectorEffect: NON_SCALING,
    },
    {
      type: 'path',
      d: glyphPath(item.glyph, x, y, a),
      fill: 'none',
      stroke: SELECTION,
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      vectorEffect: NON_SCALING,
    }
  );
  return [
    {
      type: 'g',
      className: 'drawsmith-kind-handle',
      'data-drawsmith-overlay': 'kindHandles',
      'data-drawsmith-state': handleWords(
        item,
        item.type,
        item.focused && 'focused'
      ),
      'data-drawsmith-handle': item.name,
      children,
    },
  ];
}

/** The way out of each side. */
const OUTWARD: Readonly<Record<string, Point>> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** The selected line's handles. At an end, a square showing how the end
 *  is held: hollow when automatic, with a bar along its side when on a
 *  side, filled with a mark into the node at its place when fixed. At a
 *  bend, round, so they read apart from the squares: filled where a
 *  person set it, hollow at the router's own corners, filled faintly at
 *  the middles of segments. At a label placed by hand, a small diamond on
 *  its top corner, and while it is dragged a dashed box where its
 *  automatic spot is, filled faintly while the label is on it. */
function lineHandles(
  item: OverlayItems['lineHandles'],
  overlay: Overlay
): readonly OverlayRecord[] {
  if (item.type === 'end') {
    const { zoom } = item;
    const r = overlay.feel.connect.size / 2 / zoom;
    const out = item.side ? OUTWARD[item.side] : undefined;
    // The bar lies along the outline where the end is, else along the side.
    const way =
      item.along ?? (out ? { x: Math.abs(out.y), y: Math.abs(out.x) } : null);
    const fixed = item.setting === 'fixed';
    const children: OverlayRecord[] = [];
    if (out && item.setting === 'side')
      children.push({
        type: 'line',
        className: 'drawsmith-end-side',
        x1: item.x - ((way?.x ?? 0) * SIDE_BAR) / zoom,
        y1: item.y - ((way?.y ?? 0) * SIDE_BAR) / zoom,
        x2: item.x + ((way?.x ?? 0) * SIDE_BAR) / zoom,
        y2: item.y + ((way?.y ?? 0) * SIDE_BAR) / zoom,
        stroke: SELECTION,
        strokeWidth: 3,
        strokeLinecap: 'round',
        vectorEffect: NON_SCALING,
      });
    if (out && fixed)
      children.push({
        type: 'line',
        className: 'drawsmith-end-tick',
        x1: item.x,
        y1: item.y,
        x2: item.x - (out.x * PLACE_TICK) / zoom,
        y2: item.y - (out.y * PLACE_TICK) / zoom,
        stroke: SELECTION,
        strokeWidth: 2,
        strokeLinecap: 'round',
        vectorEffect: NON_SCALING,
      });
    children.push({
      type: 'rect',
      'data-drawsmith-end': item.end,
      'data-drawsmith-end-setting': item.setting,
      x: item.x - r,
      y: item.y - r,
      width: 2 * r,
      height: 2 * r,
      rx: 1.5 / zoom,
      fill: fixed ? SELECTION : SURFACE,
      stroke: fixed ? SURFACE : SELECTION,
      strokeWidth: 1.5,
      vectorEffect: NON_SCALING,
    });
    return [
      {
        type: 'g',
        className: 'drawsmith-end',
        'data-drawsmith-overlay': 'lineHandles',
        'data-drawsmith-state': handleWords(item),
        children,
      },
    ];
  }
  if (item.type !== 'label') {
    const middle = item.type === 'middle';
    const { bend } = overlay.feel;
    const solid = middle || item.set;
    return [
      {
        type: 'circle',
        className: 'drawsmith-bend',
        'data-drawsmith-overlay': 'lineHandles',
        'data-drawsmith-state': handleWords(item, item.set && 'set'),
        'data-drawsmith-bend': item.type,
        'data-drawsmith-bend-index': item.index,
        cx: item.x,
        cy: item.y,
        'data-drawsmith-bend-set': item.set || undefined,
        r: (middle ? bend.middle : bend.size) / 2 / item.zoom,
        fill: solid ? SELECTION : SURFACE,
        fillOpacity: middle ? 0.8 : 1,
        stroke: solid ? SURFACE : SELECTION,
        strokeWidth: 1.5,
        vectorEffect: NON_SCALING,
      },
    ];
  }
  const zoom = handleZoom(overlay);
  const r = LABEL_MARK / 2 / zoom;
  const x = item.box.x + item.box.w;
  const y = item.box.y;
  const children: OverlayRecord[] = [];
  if (item.auto)
    children.push({
      type: 'rect',
      'data-drawsmith-label-place': 'automatic',
      x: item.auto.x,
      y: item.auto.y,
      width: item.auto.w,
      height: item.auto.h,
      rx: 2 / zoom,
      fill: SELECTION,
      fillOpacity: item.onAuto ? 0.16 : 0,
      stroke: SELECTION,
      strokeWidth: STROKE,
      strokeDasharray: '3 3',
      vectorEffect: NON_SCALING,
    });
  children.push({
    type: 'path',
    'data-drawsmith-label-place': 'set',
    d: `M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z`,
    fill: SELECTION,
    stroke: SURFACE,
    strokeWidth: 1.5,
    vectorEffect: NON_SCALING,
  });
  return [
    {
      type: 'g',
      className: 'drawsmith-label-place',
      'data-drawsmith-overlay': 'lineHandles',
      'data-drawsmith-state': undefined,
      children,
    },
  ];
}

/** A point a line starts from or lands on. The point under the pointer
 *  grows a little and takes a faint wash, so it reads as something to
 *  press. */
function connectPoints(
  item: OverlayItems['connectPoints'],
  overlay: Overlay
): readonly OverlayRecord[] {
  const r = overlay.feel.connect.size / 2 / item.zoom;
  return [
    {
      type: 'circle',
      className: 'drawsmith-connect-point',
      'data-drawsmith-overlay': 'connectPoints',
      'data-drawsmith-state': stateWords(
        item.hovered && 'hovered',
        item.active && 'active',
        item.pressed && 'pressed',
        item.touch && 'touch'
      ),
      'data-drawsmith-port': item.port,
      'data-drawsmith-port-node': item.id,
      cx: item.x,
      cy: item.y,
      r: item.hovered ? r * HOT_PORT : r,
      fill: item.active
        ? SELECTION
        : item.hovered
          ? 'color-mix(in srgb, var(--drawsmith-selection) 20%, var(--drawsmith-surface))'
          : SURFACE,
      stroke: SELECTION,
      strokeWidth: item.hovered ? 2 : 1.5,
      vectorEffect: NON_SCALING,
    },
  ];
}

/** The arrowhead at the tip of `line`, as path data. */
function headPath(line: readonly Point[]): string {
  const tip = line[line.length - 1] as Point;
  const from = line[line.length - 2] as Point;
  const len = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const ux = (tip.x - from.x) / len;
  const uy = (tip.y - from.y) / len;
  const bx = tip.x - ux * HEAD_LENGTH;
  const by = tip.y - uy * HEAD_LENGTH;
  return `M${tip.x} ${tip.y}L${bx - uy * HEAD_HALF} ${by + ux * HEAD_HALF}L${bx + uy * HEAD_HALF} ${by - ux * HEAD_HALF}Z`;
}

/** What connecting draws besides the points and the end handles: the line
 *  of the edge being drawn with its arrowhead, an outline round the node
 *  it would end at, the side it would arrive on, the ring where other
 *  lines end, the side an end slides along with its marks, and the other
 *  lines a drop moves. Over a node `canConnect` refuses, the line is
 *  dashed with no head, the node has a dashed outline, and the reason is
 *  written under it, in the same colours. */
function connectPreview(
  item: OverlayItems['connectPreview'],
  overlay: Overlay
): readonly OverlayRecord[] {
  const { zoom } = item;
  const marks = (className: string, state?: string) =>
    ({
      className,
      'data-drawsmith-overlay': 'connectPreview',
      'data-drawsmith-state': state,
    }) as const;
  switch (item.type) {
    case 'target':
      return [
        outlineRecord(
          { type: 'node', id: '', box: item.box },
          zoom,
          false,
          'connectPreview',
          'drawsmith-target',
          undefined
        ),
      ];
    case 'refused': {
      const children: OverlayRecord[] = [
        {
          type: 'rect',
          x: item.box.x - GAP / zoom,
          y: item.box.y - GAP / zoom,
          width: item.box.w + (2 * GAP) / zoom,
          height: item.box.h + (2 * GAP) / zoom,
          rx: RADIUS / zoom,
          fill: 'none',
          stroke: SELECTION,
          strokeWidth: STROKE,
          strokeDasharray: '4 3',
          vectorEffect: NON_SCALING,
        },
      ];
      if (item.reason)
        children.push({
          type: 'text',
          x: item.box.x + item.box.w / 2,
          y: item.box.y + item.box.h + (GAP + 16) / zoom,
          textAnchor: 'middle',
          fontSize: 12 / zoom,
          fill: SELECTION,
          stroke: SURFACE,
          strokeWidth: 4 / zoom,
          paintOrder: 'stroke',
          direction: 'ltr',
          unicodeBidi: 'plaintext',
          text: item.reason,
        });
      return [
        {
          type: 'g',
          ...marks('drawsmith-refused', 'refused'),
          'data-drawsmith-refused': item.id,
          children,
        },
      ];
    }
    case 'side':
      return [
        {
          type: 'line',
          ...marks('drawsmith-connect-side'),
          x1: item.from.x,
          y1: item.from.y,
          x2: item.to.x,
          y2: item.to.y,
          stroke: SELECTION,
          strokeWidth: STROKE * 2,
          strokeLinecap: 'round',
          vectorEffect: NON_SCALING,
        },
      ];
    case 'line': {
      const children: OverlayRecord[] = [
        {
          type: 'path',
          d: through(item.points),
          fill: 'none',
          stroke: SELECTION,
          strokeWidth: STROKE,
          strokeLinejoin: 'round',
          strokeDasharray: item.refused ? '4 3' : undefined,
          vectorEffect: NON_SCALING,
        },
      ];
      if (item.head && item.points.length >= 2)
        children.push({
          type: 'path',
          d: headPath(item.points),
          fill: SELECTION,
        });
      return [
        {
          type: 'g',
          ...marks(
            'drawsmith-connect-preview',
            stateWords(item.refused && 'refused')
          ),
          children,
        },
      ];
    }
    case 'moved':
      return [
        {
          type: 'path',
          ...marks('drawsmith-connect-moved'),
          d: through(item.points),
          fill: 'none',
          stroke: SELECTION,
          strokeWidth: STROKE,
          strokeOpacity: 0.6,
          strokeLinejoin: 'round',
          vectorEffect: NON_SCALING,
        },
      ];
    case 'merge':
      // The point the end lands on, open when the lines do not merge.
      return [
        {
          type: 'circle',
          ...marks('drawsmith-merge', item.merges ? 'merges' : 'apart'),
          'data-drawsmith-merge': item.merges ? 'merges' : 'apart',
          cx: item.x,
          cy: item.y,
          r: (overlay.touch ? MERGE_RING_TOUCH : MERGE_RING) / zoom,
          fill: 'none',
          stroke: SELECTION,
          strokeWidth: 2,
          strokeDasharray: item.merges ? undefined : '3 3',
          vectorEffect: NON_SCALING,
        },
      ];
    case 'slide':
      return [
        {
          type: 'g',
          ...marks('drawsmith-slide'),
          children: [
            // The side as drawn on the outline, which the end slides on.
            {
              type: 'path',
              d: through(item.line),
              fill: 'none',
              stroke: SELECTION,
              strokeWidth: STROKE * 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              vectorEffect: NON_SCALING,
            },
            ...item.ticks.map((t): OverlayLine => {
              // Across the outline where it is.
              const half = (t.active ? SLIDE_TICK * 1.4 : SLIDE_TICK) / zoom;
              return {
                type: 'line',
                key: `${t.x} ${t.y}`,
                'data-drawsmith-slide-tick': t.active ? 'active' : 'idle',
                x1: t.x + t.along.y * half,
                y1: t.y - t.along.x * half,
                x2: t.x - t.along.y * half,
                y2: t.y + t.along.x * half,
                stroke: SELECTION,
                strokeWidth: t.active ? 2.5 : 1.5,
                strokeLinecap: 'round',
                vectorEffect: NON_SCALING,
              };
            }),
          ],
        },
      ];
  }
}

/** What a drag would drop into: its outline drawn heavier, with a faint
 *  wash, in the selection colour; the gap it would go into, a short
 *  line; and the bar where it stops. */
function dropMarks(item: OverlayItems['dropMarks']): readonly OverlayRecord[] {
  if (item.type === 'drop') {
    // A line is never a drop target; it draws an empty group.
    if (item.box === NO_BOX) return [{ type: 'g', children: [] }];
    const { box } = item;
    return [
      {
        type: 'rect',
        className: 'drawsmith-drop',
        'data-drawsmith-overlay': 'dropMarks',
        'data-drawsmith-state': undefined,
        x: box.x,
        y: box.y,
        width: box.w,
        height: box.h,
        rx: RADIUS / item.zoom,
        fill: SELECTION,
        fillOpacity: 0.06,
        stroke: SELECTION,
        strokeWidth: 2.5,
        vectorEffect: NON_SCALING,
      },
    ];
  }
  const insert = item.type === 'insert';
  return [
    {
      type: 'line',
      className: insert ? 'drawsmith-insert' : 'drawsmith-stop',
      'data-drawsmith-overlay': 'dropMarks',
      'data-drawsmith-state': undefined,
      x1: item.from.x,
      y1: item.from.y,
      x2: item.to.x,
      y2: item.to.y,
      stroke: SELECTION,
      strokeWidth: insert ? 3 : 2,
      strokeLinecap: 'round',
      vectorEffect: NON_SCALING,
    },
  ];
}

/** The box of an outline that has none: a drop over a line. */
export const NO_BOX: Rect = { x: 0, y: 0, w: 0, h: 0 };

/** Where the ghost of a node being placed is drawn: at its box, turned
 *  about its middle as the node will be. */
export function ghostTransform(g: OverlayItems['ghost']): string {
  const at = `translate(${g.box.x} ${g.box.y})`;
  return g.angle
    ? `${at} rotate(${g.angle} ${g.box.w / 2} ${g.box.h / 2})`
    : at;
}

/** What is being placed or dragged in: its outline, dashed, with a faint
 *  wash. */
function ghost(item: OverlayItems['ghost']): readonly OverlayRecord[] {
  return [
    {
      type: 'path',
      className: 'drawsmith-ghost',
      'data-drawsmith-overlay': 'ghost',
      'data-drawsmith-state': undefined,
      transform: ghostTransform(item),
      d: item.d,
      fill: SELECTION,
      fillOpacity: 0.12,
      stroke: SELECTION,
      strokeWidth: STROKE,
      strokeDasharray: '4 3',
      vectorEffect: NON_SCALING,
    },
  ];
}

/** A region shown: a dashed hairline round its box (the selection's
 *  outline instead once it is selected) and its chip above the top
 *  leading corner, the region's name or kind in small words on the
 *  surface colour, or far out a grip of six dots. */
function regions(item: OverlayItems['regions']): readonly OverlayRecord[] {
  const { zoom } = item;
  const c = {
    x: item.chip.x + item.box.x,
    y: item.chip.y + item.box.y,
    w: item.chip.w,
    h: item.chip.h,
  };
  const r = 4 / zoom;
  const children: OverlayRecord[] = [];
  // A selected region has the selection's outline already.
  if (!item.selected)
    children.push({
      type: 'rect',
      x: item.box.x,
      y: item.box.y,
      width: item.box.w,
      height: item.box.h,
      fill: 'none',
      stroke: SELECTION,
      strokeOpacity: 0.55,
      strokeWidth: 1,
      strokeDasharray: '4 3',
      vectorEffect: NON_SCALING,
    });
  const chip: OverlayRecord[] = [
    {
      type: 'rect',
      x: c.x,
      y: c.y,
      width: c.w,
      height: c.h,
      rx: r,
      fill: item.selected ? SELECTION : SURFACE,
      stroke: SELECTION,
      strokeWidth: 1,
      vectorEffect: NON_SCALING,
    },
  ];
  if (item.words === null) {
    // Six dots in two rows, where the view is too far out for words.
    const step = 4 / zoom;
    const cx = c.x + c.w / 2;
    const cy = c.y + c.h / 2;
    const dots: OverlayCircle[] = [];
    for (const dy of [-0.5, 0.5])
      for (const dx of [-1, 0, 1])
        dots.push({
          type: 'circle',
          key: `${dx},${dy}`,
          cx: cx + dx * step,
          cy: cy + dy * step,
          r: 1 / zoom,
          fill: item.selected ? SURFACE : SELECTION,
        });
    chip.push({ type: 'g', children: dots });
  } else
    chip.push({
      type: 'text',
      x: item.rtl
        ? c.x + c.w - REGION_CHIP.pad / zoom
        : c.x + REGION_CHIP.pad / zoom,
      y: c.y + c.h / 2,
      dominantBaseline: 'central',
      // Start is the right end of text set right to left, so the words
      // begin at the padding on either side.
      textAnchor: 'start',
      direction: item.rtl ? 'rtl' : 'ltr',
      fontSize: REGION_CHIP.font / zoom,
      fontWeight: 600,
      fontFamily: 'var(--drawsmith-font)',
      fill: item.selected ? SURFACE : SELECTION,
      text: item.words,
    });
  children.push({
    type: 'g',
    className: 'drawsmith-region-chip',
    children: chip,
  });
  return [
    {
      type: 'g',
      className: 'drawsmith-region',
      'data-drawsmith-overlay': 'regions',
      'data-drawsmith-state': stateWords(
        item.selected && 'selected',
        item.hovered && 'hovered',
        item.far && 'far'
      ),
      children,
    },
  ];
}

/** Where a hint's words are drawn: above and after the pointer, or, for
 *  one that keeps clear of a point, beyond the pointer on the side away
 *  from it, anchored so the words run outward. */
function hintPlace(
  hint: OverlayItems['hint'],
  zoom: number
): {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end' | undefined;
  baseline: 'middle' | undefined;
} {
  const a = hint.away;
  const dx = a ? hint.x - a.x : 0;
  const dy = a ? hint.y - a.y : 0;
  const len = Math.hypot(dx, dy);
  if (!a || len === 0)
    return {
      x: hint.x + HINT_GAP / zoom,
      y: hint.y - HINT_GAP / zoom,
      anchor: undefined,
      baseline: undefined,
    };
  const ux = dx / len;
  const uy = dy / len;
  return {
    x: hint.x + (ux * HINT_AWAY) / zoom,
    y: hint.y + (uy * HINT_AWAY) / zoom,
    anchor: ux > 0.4 ? 'start' : ux < -0.4 ? 'end' : 'middle',
    baseline: 'middle',
  };
}

/** The words near the pointer over a handle: what it is, and its way
 *  back in the muted ink, on one still line with a halo of the surface
 *  colour so it reads over the drawing. */
function hint(item: OverlayItems['hint']): readonly OverlayRecord[] {
  const { zoom } = item;
  const place = hintPlace(item, zoom);
  return [
    {
      type: 'text',
      className: 'drawsmith-hint',
      'data-drawsmith-overlay': 'hint',
      'data-drawsmith-state': undefined,
      x: place.x,
      y: place.y,
      textAnchor: place.anchor,
      dominantBaseline: place.baseline,
      fontSize: HINT_SIZE / zoom,
      fontFamily: 'var(--drawsmith-font)',
      fill: 'var(--drawsmith-ink)',
      stroke: SURFACE,
      strokeWidth: 4 / zoom,
      paintOrder: 'stroke',
      unicodeBidi: 'plaintext',
      children: item.back
        ? [
            { type: 'tspan', key: 'text', text: item.text },
            {
              type: 'tspan',
              key: 'back',
              fill: 'var(--drawsmith-muted)',
              text: ` · ${item.back}`,
            },
          ]
        : [{ type: 'tspan', key: 'text', text: item.text }],
    },
  ];
}

/** Where a long press took effect: a ring that fades in and out once,
 *  and is simply shown for a reader who prefers reduced motion. */
function holdRing(item: OverlayItems['holdRing']): readonly OverlayRecord[] {
  return [
    {
      type: 'circle',
      key: `${item.x} ${item.y}`,
      className: 'drawsmith-hold',
      'data-drawsmith-overlay': 'holdRing',
      'data-drawsmith-state': undefined,
      cx: item.x,
      cy: item.y,
      r: HOLD_RADIUS / item.zoom,
      fill: SELECTION,
      fillOpacity: 0.12,
      stroke: SELECTION,
      strokeWidth: 1.5,
      opacity: 0.6,
      vectorEffect: NON_SCALING,
      fade: item.duration,
    },
  ];
}

/** The library's look of every overlay drawn from records. A host
 *  spreads it and replaces one (`{ ...defaultLooks, connectPoints }`), or
 *  calls one from its own look to keep the library's for some items. */
export const defaultLooks: Looks = {
  selection,
  selectedRow,
  marquee,
  guides,
  resizeHandles,
  rotateHandle,
  lineHandles,
  connectPoints,
  connectPreview,
  dropMarks,
  ghost,
  regions,
  kindHandles,
  hint,
  holdRing,
};
