// What the editor draws over the diagram: outlines round the selection and
// the element under the pointer, the selection rectangle, the guides of a
// snap that holds, and the resize handles. Drawn in the
// diagram's own units inside the transformed group; strokes do not scale,
// and gaps are divided by the zoom, so they look the same at every zoom.
// Colours come from the theme's variables only.

import type { Rect } from '@drawsmith/core';
import { fmt, rotatedCorners } from '@drawsmith/core/svg';
import {
  type BendHandle,
  type ConnectOverlay,
  type EndHandle,
  type Ghost,
  type LabelPlaceMark,
  type Outline,
  type Overlay,
  type PointerHint,
  REGION_CHIP,
  type RegionMark,
  type ResizeHandle,
  type RotateHandle,
  type SnapGuide,
} from '@drawsmith/dom/edit';
import { memo, type ReactElement, useLayoutEffect, useRef } from 'react';
import { meets } from './items';

/** Room between an element and its outline, in screen pixels. */
const GAP = 4;
/** Width of a selection outline, in screen pixels. */
const STROKE = 1.5;
/** Width of the band drawn along a selected edge, in screen pixels. */
const EDGE_BAND = 7;
/** Corner radius of an outline, in screen pixels. */
const RADIUS = 6;
/** Side of a resize handle, in screen pixels. */
const HANDLE = 8;
/** Half the length of the ticks of a gap or size marker, in screen
 *  pixels. */
const TICK = 4;
/** How far outside a box its size marker is drawn, in screen pixels:
 *  beyond the resize handles, which reach 8 px out, and the connection
 *  points of a selected node, which reach 24 (26 for a finger), so its
 *  ticks cross neither. */
const SIZE_OFFSET = 32;
/** How much larger handles are drawn while the last pointer was a
 *  finger, which hides what it aims at. */
const TOUCH_SCALE = 1.5;
/** Radius of the ring where a long press took effect, in screen
 *  pixels. */
const HOLD_RADIUS = 22;

interface OutlineProps {
  outline: Outline;
  zoom: number;
  hover: boolean;
}

/** Whether two outlines draw the same thing. */
function sameShape(a: OutlineProps, b: OutlineProps): boolean {
  if (a.zoom !== b.zoom || a.hover !== b.hover) return false;
  const p = a.outline;
  const q = b.outline;
  if (p === q) return true;
  if (p.kind === 'edge' || q.kind === 'edge')
    return p.kind === 'edge' && q.kind === 'edge' && p.points === q.points;
  return (
    p.box.x === q.box.x &&
    p.box.y === q.box.y &&
    p.box.w === q.box.w &&
    p.box.h === q.box.h &&
    (p.angle ?? 0) === (q.angle ?? 0)
  );
}

/** The `transform` that turns an outline with its node about the centre
 *  of its box; undefined when the node is not turned. */
function turnOf(o: Outline): string | undefined {
  if (o.kind === 'edge' || !o.angle) return undefined;
  const { box } = o;
  return `rotate(${fmt(o.angle)} ${fmt(box.x + box.w / 2)} ${fmt(box.y + box.h / 2)})`;
}

/** Whether an outline lies at least partly inside `area`. */
function seen(o: Outline, area: Rect): boolean {
  if (o.kind !== 'edge')
    return meets(area, o.box.x, o.box.y, o.box.x + o.box.w, o.box.y + o.box.h);
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of o.points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return meets(area, x0, y0, x1, y1);
}

/** One outline. Memoised, so a selection of hundreds redraws only the
 *  outlines that moved. */
const OutlineShape = memo(function OutlineShape(
  props: OutlineProps
): ReactElement {
  const { outline, zoom, hover } = props;
  const opacity = hover ? 0.55 : 1;
  if (outline.kind === 'edge') {
    const d = outline.points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
      .join('');
    return (
      <path
        d={d}
        fill='none'
        stroke='var(--drawsmith-selection)'
        strokeOpacity={hover ? 0.18 : 0.3}
        strokeWidth={EDGE_BAND}
        strokeLinecap='round'
        strokeLinejoin='round'
        vectorEffect='non-scaling-stroke'
      />
    );
  }
  const gap = GAP / zoom;
  const { box } = outline;
  return (
    <rect
      x={box.x - gap}
      y={box.y - gap}
      width={box.w + 2 * gap}
      height={box.h + 2 * gap}
      transform={turnOf(outline)}
      rx={RADIUS / zoom}
      fill='none'
      stroke='var(--drawsmith-selection)'
      strokeOpacity={opacity}
      strokeWidth={STROKE}
      vectorEffect='non-scaling-stroke'
    />
  );
}, sameShape);

/** Room between an entered group's members and its outline, in screen
 *  pixels: wider than the selection's, so the two read apart. */
const ENTERED_GAP = 8;

/** The faint dashed outline round a group that is not drawn while the
 *  selection is inside it, so a person can see what they are working
 *  inside. */
function EnteredGroup(props: {
  outline: Outline;
  zoom: number;
}): ReactElement | null {
  const { outline, zoom } = props;
  if (outline.kind === 'edge') return null;
  const gap = ENTERED_GAP / zoom;
  const { box } = outline;
  return (
    <rect
      className='drawsmith-entered'
      data-drawsmith-outline={outline.id}
      x={box.x - gap}
      y={box.y - gap}
      width={box.w + 2 * gap}
      height={box.h + 2 * gap}
      rx={RADIUS / zoom}
      fill='none'
      stroke='var(--drawsmith-selection)'
      strokeOpacity={0.45}
      strokeWidth={1}
      strokeDasharray='4 3'
      vectorEffect='non-scaling-stroke'
    />
  );
}

/** Room between the selection outline and the focus ring round it, and
 *  the ring's width, in screen pixels. */
const RING_GAP = 3;
const RING = 2;

/** The ring round the element a walk by key reached: a second, heavier
 *  outline outside the selection's, so the place shows among many
 *  selected and round a node only a few pixels across from far away; on
 *  an edge, its line drawn over the selection's band. */
function FocusRing(props: { outline: Outline; zoom: number }): ReactElement {
  const { outline, zoom } = props;
  const paint = {
    className: 'drawsmith-focus',
    fill: 'none',
    stroke: 'var(--drawsmith-selection)',
    strokeWidth: RING,
    vectorEffect: 'non-scaling-stroke',
  } as const;
  if (outline.kind === 'edge')
    return (
      <path
        {...paint}
        d={outline.points
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
          .join('')}
        strokeLinecap='round'
        strokeLinejoin='round'
      />
    );
  const gap = (GAP + STROKE + RING_GAP) / zoom;
  const { box } = outline;
  return (
    <rect
      {...paint}
      x={box.x - gap}
      y={box.y - gap}
      width={box.w + 2 * gap}
      height={box.h + 2 * gap}
      transform={turnOf(outline)}
      rx={(RADIUS + RING_GAP) / zoom}
    />
  );
}

/** More selected outlines than this are drawn as one path for boxes and
 *  one for edges, so selecting thousands of elements adds two elements to
 *  the page rather than thousands. */
const MERGE_ABOVE = 100;

/** Many outlines at once: the same rounded boxes and edge bands, each
 *  kind one path. Where two bands cross they are not drawn darker. */
function ManyOutlines(props: {
  outlines: readonly Outline[];
  zoom: number;
}): ReactElement {
  const { outlines, zoom } = props;
  const gap = GAP / zoom;
  let boxes = '';
  let lines = '';
  for (const o of outlines) {
    if (o.kind === 'edge') {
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
  return (
    <>
      {lines ? (
        <path
          d={lines}
          fill='none'
          stroke='var(--drawsmith-selection)'
          strokeOpacity={0.3}
          strokeWidth={EDGE_BAND}
          strokeLinecap='round'
          strokeLinejoin='round'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {boxes ? (
        <path
          d={boxes}
          fill='none'
          stroke='var(--drawsmith-selection)'
          strokeWidth={STROKE}
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
    </>
  );
}

/** The kinds of guide drawn, each as one path, in the order they are
 *  painted. */
const GUIDE_KINDS = ['align', 'gap', 'size'] as const;

/** The snap guides, all of one kind as one path: lines where boxes line
 *  up, a marker across each of a run of equal gaps, and a marker along
 *  each side of one size. A guide of a kind not known here is not
 *  drawn. */
function Guides(props: {
  guides: readonly SnapGuide[];
  zoom: number;
}): ReactElement {
  const { guides, zoom } = props;
  const t = TICK / zoom;
  const out = SIZE_OFFSET / zoom;
  const d: Record<(typeof GUIDE_KINDS)[number], string> = {
    align: '',
    gap: '',
    size: '',
  };
  for (const guide of guides) {
    const across = guide.axis === 'x';
    if (guide.kind === 'align')
      d.align += across
        ? `M${guide.at} ${guide.from}V${guide.to}`
        : `M${guide.from} ${guide.at}H${guide.to}`;
    else if (guide.kind === 'gap')
      for (const g of guide.gaps)
        d.gap += across
          ? `M${g.start} ${g.at}H${g.end}M${g.start} ${g.at - t}v${2 * t}M${g.end} ${g.at - t}v${2 * t}`
          : `M${g.at} ${g.start}V${g.end}M${g.at - t} ${g.start}h${2 * t}M${g.at - t} ${g.end}h${2 * t}`;
    else if (guide.kind === 'size')
      for (const b of guide.boxes) {
        // Beyond the box's far edge, a tick at each end and the middle.
        const at = b.at + out;
        const ticks = [b.start, (b.start + b.end) / 2, b.end];
        d.size += across
          ? `M${b.start} ${at}H${b.end}${ticks.map(x => `M${x} ${at - t}v${2 * t}`).join('')}`
          : `M${at} ${b.start}V${b.end}${ticks.map(y => `M${at - t} ${y}h${2 * t}`).join('')}`;
      }
  }
  return (
    <g className='drawsmith-guides'>
      {GUIDE_KINDS.map(kind =>
        d[kind] ? (
          <path
            key={kind}
            data-drawsmith-guide={kind}
            d={d[kind]}
            fill='none'
            stroke='var(--drawsmith-guide)'
            strokeWidth={1}
            vectorEffect='non-scaling-stroke'
          />
        ) : null
      )}
    </g>
  );
}

/** A resize handle: a small square, the same size on screen at every
 *  zoom, white with the selection colour round it, turned with a turned
 *  node. */
function Handle(props: { handle: ResizeHandle; zoom: number }): ReactElement {
  const { handle, zoom } = props;
  const side = HANDLE / zoom;
  return (
    <rect
      data-drawsmith-handle={handle.handle}
      transform={
        handle.angle
          ? `rotate(${handle.angle} ${handle.x} ${handle.y})`
          : undefined
      }
      x={handle.x - side / 2}
      y={handle.y - side / 2}
      width={side}
      height={side}
      rx={1.5 / zoom}
      fill='var(--drawsmith-surface)'
      stroke='var(--drawsmith-selection)'
      strokeWidth={1.5}
      vectorEffect='non-scaling-stroke'
    />
  );
}

/** Where the ghost of a node being placed is drawn: at its box, turned
 *  about its middle as the node will be. */
function ghostTransform(g: Ghost): string {
  const at = `translate(${g.box.x} ${g.box.y})`;
  return g.angle
    ? `${at} rotate(${g.angle} ${g.box.w / 2} ${g.box.h / 2})`
    : at;
}

/** Diameter of the rotate handle, in screen pixels. */
const ROTATE = 10;

/** The handle that turns the one selected node: a round handle, white
 *  with the selection colour round it as the resize handles are, and a
 *  thin line from it to the corner it stands off. */
function RotateMark(props: {
  handle: RotateHandle;
  zoom: number;
}): ReactElement {
  const { handle: m, zoom } = props;
  const r = ROTATE / 2 / zoom;
  const dx = m.x - m.corner.x;
  const dy = m.y - m.corner.y;
  const len = Math.hypot(dx, dy) || 1;
  // From the selection outline's corner to the edge of the handle.
  const from = Math.min(len, GAP / zoom);
  return (
    <g className='drawsmith-rotate'>
      {len > from + r ? (
        <line
          x1={m.corner.x + (dx / len) * from}
          y1={m.corner.y + (dy / len) * from}
          x2={m.x - (dx / len) * r}
          y2={m.y - (dy / len) * r}
          stroke='var(--drawsmith-selection)'
          strokeWidth={1}
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      <circle
        data-drawsmith-rotate={m.id}
        cx={m.x}
        cy={m.y}
        r={r}
        fill='var(--drawsmith-surface)'
        stroke='var(--drawsmith-selection)'
        strokeWidth={1.5}
        vectorEffect='non-scaling-stroke'
      />
    </g>
  );
}

/** How far outside its box the box round several selected elements is
 *  drawn, in screen pixels: through the middle of its handles. */
const RESIZE_BOX_OFFSET = 4;

/** The box round several selected elements that the handles resize
 *  together: one thin line through the middle of the handles, the same
 *  width on screen at every zoom. */
function ResizeBox(props: { box: Rect; zoom: number }): ReactElement {
  const { box, zoom } = props;
  const o = RESIZE_BOX_OFFSET / zoom;
  return (
    <rect
      className='drawsmith-resize-box'
      x={box.x - o}
      y={box.y - o}
      width={box.w + 2 * o}
      height={box.h + 2 * o}
      fill='none'
      stroke='var(--drawsmith-selection)'
      strokeWidth={1}
      vectorEffect='non-scaling-stroke'
    />
  );
}

/** The overlay, as SVG elements for the canvas's transformed group. With
 *  an `area`, the part of a large diagram drawn, outlines of the selection
 *  outside it are left out, as the items they go round are. */
export function OverlayLayer(props: {
  overlay: Overlay;
  area?: Rect | null;
}): ReactElement {
  const { overlay, area } = props;
  const { zoom, marquee } = overlay;
  // Handles are sized by the zoom they are given, so a smaller one draws
  // them larger on screen.
  const handleZoom = overlay.touch ? zoom / TOUCH_SCALE : zoom;
  const selection = area
    ? overlay.selection.filter(o => seen(o, area))
    : overlay.selection;
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: the overlay holds nothing that takes focus
    <g className='drawsmith-overlay' pointerEvents='none' aria-hidden='true'>
      {overlay.entered ? (
        <EnteredGroup outline={overlay.entered} zoom={zoom} />
      ) : null}
      {overlay.regions.length > 0 ? (
        <RegionLayer marks={overlay.regions} zoom={zoom} />
      ) : null}
      {overlay.hover ? (
        <OutlineShape outline={overlay.hover} zoom={zoom} hover />
      ) : null}
      {overlay.drop ? <DropTarget outline={overlay.drop} zoom={zoom} /> : null}
      {selection.length > MERGE_ABOVE ? (
        <ManyOutlines outlines={selection} zoom={zoom} />
      ) : (
        selection.map(o => (
          <OutlineShape
            key={`${o.kind}:${o.id}`}
            outline={o}
            zoom={zoom}
            hover={false}
          />
        ))
      )}
      {overlay.focus ? <FocusRing outline={overlay.focus} zoom={zoom} /> : null}
      {marquee ? (
        <rect
          className='drawsmith-marquee'
          x={marquee.x}
          y={marquee.y}
          width={marquee.w}
          height={marquee.h}
          fill='var(--drawsmith-selection)'
          fillOpacity={0.08}
          stroke='var(--drawsmith-selection)'
          strokeWidth={1}
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {overlay.guides.length > 0 ? (
        <Guides guides={overlay.guides} zoom={zoom} />
      ) : null}
      {overlay.connect ? (
        <ConnectLayer
          connect={overlay.connect}
          zoom={handleZoom}
          touch={overlay.touch}
        />
      ) : null}
      {overlay.resizeBox ? (
        <ResizeBox box={overlay.resizeBox} zoom={zoom} />
      ) : null}
      <g className='drawsmith-handles'>
        {overlay.handles.map(m => (
          <Handle key={m.handle} handle={m} zoom={handleZoom} />
        ))}
      </g>
      {overlay.rotate ? (
        <RotateMark handle={overlay.rotate} zoom={handleZoom} />
      ) : null}
      {overlay.ghost ? (
        <path
          className='drawsmith-ghost'
          transform={ghostTransform(overlay.ghost)}
          d={overlay.ghost.d}
          fill='var(--drawsmith-selection)'
          fillOpacity={0.12}
          stroke='var(--drawsmith-selection)'
          strokeWidth={STROKE}
          strokeDasharray='4 3'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {overlay.insert ? (
        <line
          className='drawsmith-insert'
          x1={overlay.insert.from.x}
          y1={overlay.insert.from.y}
          x2={overlay.insert.to.x}
          y2={overlay.insert.to.y}
          stroke='var(--drawsmith-selection)'
          strokeWidth={3}
          strokeLinecap='round'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {overlay.stop ? (
        <line
          className='drawsmith-stop'
          x1={overlay.stop.from.x}
          y1={overlay.stop.from.y}
          x2={overlay.stop.to.x}
          y2={overlay.stop.to.y}
          stroke='var(--drawsmith-selection)'
          strokeWidth={2}
          strokeLinecap='round'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {overlay.bends.length > 0 ? (
        <BendLayer handles={overlay.bends} zoom={handleZoom} />
      ) : null}
      {overlay.labelPlace ? (
        <LabelPlaceLayer mark={overlay.labelPlace} zoom={handleZoom} />
      ) : null}
      {overlay.hint ? <Hint hint={overlay.hint} zoom={zoom} /> : null}
      {overlay.hold ? (
        <HoldRing
          key={`${overlay.hold.x} ${overlay.hold.y}`}
          x={overlay.hold.x}
          y={overlay.hold.y}
          zoom={zoom}
        />
      ) : null}
    </g>
  );
}

/** Diameter of a bend handle, and of the smaller one at the middle of a
 *  segment, in screen pixels. */
const BEND = 10;
const BEND_MIDDLE = 8;

/** The handles that bend the selected edge: round, so they read apart
 *  from the squares at its ends and round a node, with a ring of the
 *  surface colour so they show on the line they sit on. A bend a person
 *  set is filled with the selection colour; the router's own corners are
 *  hollow, and the middles of segments are filled faintly. */
function BendLayer(props: {
  handles: readonly BendHandle[];
  zoom: number;
}): ReactElement {
  const { handles, zoom } = props;
  return (
    <g className='drawsmith-bends'>
      {handles.map(m => (
        <circle
          key={`${m.middle ? 'm' : 'b'}${m.index}`}
          data-drawsmith-bend={m.middle ? 'middle' : 'bend'}
          data-drawsmith-bend-index={m.index}
          cx={m.x}
          cy={m.y}
          data-drawsmith-bend-set={m.set || undefined}
          r={(m.middle ? BEND_MIDDLE : BEND) / 2 / zoom}
          fill={
            m.middle || m.set
              ? 'var(--drawsmith-selection)'
              : 'var(--drawsmith-surface)'
          }
          fillOpacity={m.middle ? 0.8 : 1}
          stroke={
            m.middle || m.set
              ? 'var(--drawsmith-surface)'
              : 'var(--drawsmith-selection)'
          }
          strokeWidth={1.5}
          vectorEffect='non-scaling-stroke'
        />
      ))}
    </g>
  );
}

/** Side of the mark at a label placed by hand, in screen pixels. */
const LABEL_MARK = 7;

/** A small diamond in the selection colour on the top corner of a label
 *  placed by hand, clear of its words, and while it is dragged a dashed box where its automatic spot
 *  is, filled faintly while the label is on it (a drop there gives it
 *  back). */
function LabelPlaceLayer(props: {
  mark: LabelPlaceMark;
  zoom: number;
}): ReactElement {
  const { mark, zoom } = props;
  const r = LABEL_MARK / 2 / zoom;
  const x = mark.box.x + mark.box.w;
  const y = mark.box.y;
  return (
    <g className='drawsmith-label-place'>
      {mark.auto ? (
        <rect
          data-drawsmith-label-place='automatic'
          x={mark.auto.x}
          y={mark.auto.y}
          width={mark.auto.w}
          height={mark.auto.h}
          rx={2 / zoom}
          fill='var(--drawsmith-selection)'
          fillOpacity={mark.onAuto ? 0.16 : 0}
          stroke='var(--drawsmith-selection)'
          strokeWidth={STROKE}
          strokeDasharray='3 3'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      <path
        data-drawsmith-label-place='set'
        d={`M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z`}
        fill='var(--drawsmith-selection)'
        stroke='var(--drawsmith-surface)'
        strokeWidth={1.5}
        vectorEffect='non-scaling-stroke'
      />
    </g>
  );
}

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

/** What connecting draws: the line of the edge being drawn with its
 *  arrowhead, an outline round the node it would end at, the connection
 *  points shown (filled where the end snapped), and the handles at the
 *  ends of the selected edge. Over a node `canConnect` refuses, the
 *  line is dashed with no head, the node has a dashed outline, and the
 *  reason is written under it, in the same colours. Points and handles are
 *  the same size on screen at every zoom; nothing fades. */
function ConnectLayer(props: {
  connect: ConnectOverlay;
  zoom: number;
  touch: boolean;
}): ReactElement {
  const { connect, zoom } = props;
  const line = connect.preview;
  const no = connect.refused;
  let head = '';
  if (line && connect.head && !no && line.length >= 2) {
    const tip = line[line.length - 1] as { x: number; y: number };
    const from = line[line.length - 2] as { x: number; y: number };
    const len = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
    const ux = (tip.x - from.x) / len;
    const uy = (tip.y - from.y) / len;
    const bx = tip.x - ux * HEAD_LENGTH;
    const by = tip.y - uy * HEAD_LENGTH;
    head = `M${tip.x} ${tip.y}L${bx - uy * HEAD_HALF} ${by + ux * HEAD_HALF}L${bx + uy * HEAD_HALF} ${by - ux * HEAD_HALF}Z`;
  }
  const r = HANDLE / 2 / zoom;
  return (
    <g className='drawsmith-connect'>
      {connect.target ? (
        <OutlineShape
          outline={{ kind: 'node', id: '', box: connect.target }}
          zoom={zoom}
          hover={false}
        />
      ) : null}
      {no ? (
        <g className='drawsmith-refused' data-drawsmith-refused={no.id}>
          <rect
            x={no.box.x - GAP / zoom}
            y={no.box.y - GAP / zoom}
            width={no.box.w + (2 * GAP) / zoom}
            height={no.box.h + (2 * GAP) / zoom}
            rx={RADIUS / zoom}
            fill='none'
            stroke='var(--drawsmith-selection)'
            strokeWidth={STROKE}
            strokeDasharray='4 3'
            vectorEffect='non-scaling-stroke'
          />
          {no.reason ? (
            <text
              x={no.box.x + no.box.w / 2}
              y={no.box.y + no.box.h + (GAP + 16) / zoom}
              textAnchor='middle'
              fontSize={12 / zoom}
              fill='var(--drawsmith-selection)'
              stroke='var(--drawsmith-surface)'
              strokeWidth={4 / zoom}
              paintOrder='stroke'
              direction='ltr'
              unicodeBidi='plaintext'
            >
              {no.reason}
            </text>
          ) : null}
        </g>
      ) : null}
      {connect.side ? (
        <line
          className='drawsmith-connect-side'
          x1={connect.side.a.x}
          y1={connect.side.a.y}
          x2={connect.side.b.x}
          y2={connect.side.b.y}
          stroke='var(--drawsmith-selection)'
          strokeWidth={STROKE * 2}
          strokeLinecap='round'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {line ? (
        <g className='drawsmith-connect-preview'>
          <path
            d={line
              .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
              .join('')}
            fill='none'
            stroke='var(--drawsmith-selection)'
            strokeWidth={STROKE}
            strokeLinejoin='round'
            strokeDasharray={no ? '4 3' : undefined}
            vectorEffect='non-scaling-stroke'
          />
          {head ? <path d={head} fill='var(--drawsmith-selection)' /> : null}
        </g>
      ) : null}
      {connect.moved?.map(m => (
        // Every other line the drop moves, as it will be drawn.
        <path
          key={m.map(p => `${p.x} ${p.y}`).join()}
          className='drawsmith-connect-moved'
          d={m.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')}
          fill='none'
          stroke='var(--drawsmith-selection)'
          strokeWidth={STROKE}
          strokeOpacity={0.6}
          strokeLinejoin='round'
          vectorEffect='non-scaling-stroke'
        />
      ))}
      {connect.merge ? (
        // The point the end lands on, open when the lines do not merge.
        <circle
          className='drawsmith-merge'
          data-drawsmith-merge={connect.merge.merges ? 'merges' : 'apart'}
          cx={connect.merge.x}
          cy={connect.merge.y}
          r={(props.touch ? MERGE_RING_TOUCH : MERGE_RING) / zoom}
          fill='none'
          stroke='var(--drawsmith-selection)'
          strokeWidth={2}
          strokeDasharray={connect.merge.merges ? undefined : '3 3'}
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {connect.ports.map(p => (
        // The point under the pointer grows a little and takes a faint
        // wash, so it reads as something to press.
        <circle
          key={`${p.id}\n${p.port}`}
          data-drawsmith-port={p.port}
          data-drawsmith-port-node={p.id}
          cx={p.x}
          cy={p.y}
          r={p.hovered ? r * HOT_PORT : r}
          fill={
            p.active
              ? 'var(--drawsmith-selection)'
              : p.hovered
                ? 'color-mix(in srgb, var(--drawsmith-selection) 20%, var(--drawsmith-surface))'
                : 'var(--drawsmith-surface)'
          }
          stroke='var(--drawsmith-selection)'
          strokeWidth={p.hovered ? 2 : 1.5}
          vectorEffect='non-scaling-stroke'
        />
      ))}
      {connect.slide ? (
        <g className='drawsmith-slide'>
          {/* The side as drawn on the outline, which the end slides on. */}
          <path
            d={connect.slide.line
              .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
              .join('')}
            fill='none'
            stroke='var(--drawsmith-selection)'
            strokeWidth={STROKE * 2}
            strokeLinecap='round'
            strokeLinejoin='round'
            vectorEffect='non-scaling-stroke'
          />
          {connect.slide.ticks.map(t => {
            // Across the outline where it is.
            const half = (t.active ? SLIDE_TICK * 1.4 : SLIDE_TICK) / zoom;
            return (
              <line
                key={`${t.x} ${t.y}`}
                data-drawsmith-slide-tick={t.active ? 'active' : 'idle'}
                x1={t.x + t.along.y * half}
                y1={t.y - t.along.x * half}
                x2={t.x - t.along.y * half}
                y2={t.y + t.along.x * half}
                stroke='var(--drawsmith-selection)'
                strokeWidth={t.active ? 2.5 : 1.5}
                strokeLinecap='round'
                vectorEffect='non-scaling-stroke'
              />
            );
          })}
        </g>
      ) : null}
      {connect.ends.map(m => (
        <EndMark key={m.end} handle={m} zoom={zoom} />
      ))}
    </g>
  );
}

/** Half the length of a mark along a side an end slides on, and of the
 *  bar and the mark that show how an end is held, in screen pixels. */
const SLIDE_TICK = 7;
const SIDE_BAR = 9;
const PLACE_TICK = 9;

/** The way out of each side. */
const OUTWARD: Readonly<Record<string, { x: number; y: number }>> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** A handle at an end of the selected edge, showing how the end is held:
 *  hollow when automatic; with a bar along its side when on a side; filled,
 *  with a mark into the node at its place, when fixed. */
function EndMark(props: { handle: EndHandle; zoom: number }): ReactElement {
  const { handle: m, zoom } = props;
  const r = HANDLE / 2 / zoom;
  const out = m.side ? OUTWARD[m.side] : undefined;
  // The bar lies along the outline where the end is, else along the side.
  const way =
    m.along ?? (out ? { x: Math.abs(out.y), y: Math.abs(out.x) } : null);
  const fixed = m.setting === 'fixed';
  return (
    <g>
      {out && m.setting === 'side' ? (
        <line
          className='drawsmith-end-side'
          x1={m.x - ((way?.x ?? 0) * SIDE_BAR) / zoom}
          y1={m.y - ((way?.y ?? 0) * SIDE_BAR) / zoom}
          x2={m.x + ((way?.x ?? 0) * SIDE_BAR) / zoom}
          y2={m.y + ((way?.y ?? 0) * SIDE_BAR) / zoom}
          stroke='var(--drawsmith-selection)'
          strokeWidth={3}
          strokeLinecap='round'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {out && fixed ? (
        <line
          className='drawsmith-end-tick'
          x1={m.x}
          y1={m.y}
          x2={m.x - (out.x * PLACE_TICK) / zoom}
          y2={m.y - (out.y * PLACE_TICK) / zoom}
          stroke='var(--drawsmith-selection)'
          strokeWidth={2}
          strokeLinecap='round'
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      <rect
        data-drawsmith-end={m.end}
        data-drawsmith-end-setting={m.setting}
        x={m.x - r}
        y={m.y - r}
        width={2 * r}
        height={2 * r}
        rx={1.5 / zoom}
        fill={fixed ? 'var(--drawsmith-selection)' : 'var(--drawsmith-surface)'}
        stroke={
          fixed ? 'var(--drawsmith-surface)' : 'var(--drawsmith-selection)'
        }
        strokeWidth={1.5}
        vectorEffect='non-scaling-stroke'
      />
    </g>
  );
}

/** Room between the pointer and its hint, and the hint's text size, in
 *  screen pixels. */
const HINT_GAP = 14;
const HINT_SIZE = 12;

/** How far a hint that keeps clear of a point stands from the pointer,
 *  in screen pixels. */
const HINT_AWAY = 24;

/** Where a hint's words are drawn: above and after the pointer, or, for
 *  one that keeps clear of a point, beyond the pointer on the side away
 *  from it, anchored so the words run outward. */
function hintPlace(
  hint: PointerHint,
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
function Hint(props: { hint: PointerHint; zoom: number }): ReactElement {
  const { hint, zoom } = props;
  const place = hintPlace(hint, zoom);
  return (
    <text
      className='drawsmith-hint'
      x={place.x}
      y={place.y}
      textAnchor={place.anchor}
      dominantBaseline={place.baseline}
      fontSize={HINT_SIZE / zoom}
      fontFamily='var(--drawsmith-font)'
      fill='var(--drawsmith-ink)'
      stroke='var(--drawsmith-surface)'
      strokeWidth={4 / zoom}
      paintOrder='stroke'
      unicodeBidi='plaintext'
    >
      <tspan>{hint.text}</tspan>
      {hint.back ? (
        <tspan fill='var(--drawsmith-muted)'>{` · ${hint.back}`}</tspan>
      ) : null}
    </text>
  );
}

/** A region shown in the overlay: a dashed hairline round its box (the
 *  selection's outline instead once it is selected) and its chip above
 *  the top leading corner, the region's name or kind in small words
 *  on the surface colour, or far out a grip of six dots. */
function RegionLayer(props: {
  marks: readonly RegionMark[];
  zoom: number;
}): ReactElement {
  const { marks, zoom } = props;
  return (
    <g className='drawsmith-regions'>
      {marks.map(m => {
        const c = m.chip;
        const r = 4 / zoom;
        return (
          <g key={m.id} className='drawsmith-region'>
            {/* A selected region has the selection's outline already. */}
            {m.selected ? null : (
              <rect
                x={m.box.x}
                y={m.box.y}
                width={m.box.w}
                height={m.box.h}
                fill='none'
                stroke='var(--drawsmith-selection)'
                strokeOpacity={0.55}
                strokeWidth={1}
                strokeDasharray='4 3'
                vectorEffect='non-scaling-stroke'
              />
            )}
            <g className='drawsmith-region-chip'>
              <rect
                x={c.x}
                y={c.y}
                width={c.w}
                height={c.h}
                rx={r}
                fill={
                  m.selected
                    ? 'var(--drawsmith-selection)'
                    : 'var(--drawsmith-surface)'
                }
                stroke='var(--drawsmith-selection)'
                strokeWidth={1}
                vectorEffect='non-scaling-stroke'
              />
              {m.words === null ? (
                <Grip chip={c} zoom={zoom} selected={m.selected} />
              ) : (
                <text
                  x={
                    m.rtl
                      ? c.x + c.w - REGION_CHIP.pad / zoom
                      : c.x + REGION_CHIP.pad / zoom
                  }
                  y={c.y + c.h / 2}
                  dominantBaseline='central'
                  // Start is the right end of text set right to left, so
                  // the words begin at the padding on either side.
                  textAnchor='start'
                  direction={m.rtl ? 'rtl' : 'ltr'}
                  fontSize={REGION_CHIP.font / zoom}
                  fontWeight={600}
                  fontFamily='var(--drawsmith-font)'
                  fill={
                    m.selected
                      ? 'var(--drawsmith-surface)'
                      : 'var(--drawsmith-selection)'
                  }
                >
                  {m.words}
                </text>
              )}
            </g>
          </g>
        );
      })}
    </g>
  );
}

/** Six dots in two rows: a region's chip when the view is too far out
 *  for its words. */
function Grip(props: {
  chip: Rect;
  zoom: number;
  selected: boolean;
}): ReactElement {
  const { chip: c, zoom, selected } = props;
  const step = 4 / zoom;
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  const dots: ReactElement[] = [];
  for (const dy of [-0.5, 0.5])
    for (const dx of [-1, 0, 1])
      dots.push(
        <circle
          key={`${dx},${dy}`}
          cx={cx + dx * step}
          cy={cy + dy * step}
          r={1 / zoom}
          fill={
            selected ? 'var(--drawsmith-surface)' : 'var(--drawsmith-selection)'
          }
        />
      );
  return <g>{dots}</g>;
}

/** The frame a drag would drop into: its outline drawn heavier, with a
 *  faint wash, in the selection colour. */
function DropTarget(props: { outline: Outline; zoom: number }): ReactElement {
  const { outline, zoom } = props;
  if (outline.kind === 'edge') return <g />;
  const { box } = outline;
  return (
    <rect
      className='drawsmith-drop'
      x={box.x}
      y={box.y}
      width={box.w}
      height={box.h}
      rx={RADIUS / zoom}
      fill='var(--drawsmith-selection)'
      fillOpacity={0.06}
      stroke='var(--drawsmith-selection)'
      strokeWidth={2.5}
      vectorEffect='non-scaling-stroke'
    />
  );
}

/** Where a long press took effect: a ring that fades in and out once,
 *  and is simply shown for a reader who prefers reduced motion. */
function HoldRing(props: { x: number; y: number; zoom: number }): ReactElement {
  const { x, y, zoom } = props;
  const ref = useRef<SVGCircleElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const win = el?.ownerDocument.defaultView;
    if (
      !el?.animate ||
      win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const a = el.animate([{ opacity: 0 }, { opacity: 0.6 }, { opacity: 0 }], {
      duration: 600,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
    return () => a.cancel();
  }, []);
  return (
    <circle
      ref={ref}
      className='drawsmith-hold'
      cx={x}
      cy={y}
      r={HOLD_RADIUS / zoom}
      fill='var(--drawsmith-selection)'
      fillOpacity={0.12}
      stroke='var(--drawsmith-selection)'
      strokeWidth={1.5}
      opacity={0.6}
      vectorEffect='non-scaling-stroke'
    />
  );
}
