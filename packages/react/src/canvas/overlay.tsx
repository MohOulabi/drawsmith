// What the editor draws over the diagram: outlines round the selection and
// the element under the pointer, the selection rectangle, the guides of a
// snap that holds, and the resize handles. Drawn in the
// diagram's own units inside the transformed group; strokes do not scale,
// and gaps are divided by the zoom, so they look the same at every zoom.
// Colours come from the theme's variables only.

import type { ReactElement } from 'react';
import type {
  ConnectMarks,
  HandleMark,
  Outline,
  Overlay,
} from '../editor/session';
import type { SnapGuide } from '../snap';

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
/** Half the length of the ticks at the ends of a gap marker, in screen
 *  pixels. */
const TICK = 4;

function OutlineShape(props: {
  outline: Outline;
  zoom: number;
  hover: boolean;
}): ReactElement {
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
        stroke='var(--ds-selection)'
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
      rx={RADIUS / zoom}
      fill='none'
      stroke='var(--ds-selection)'
      strokeOpacity={opacity}
      strokeWidth={STROKE}
      vectorEffect='non-scaling-stroke'
    />
  );
}

/** A snap guide: a line where boxes line up, or a marker across each of
 *  a run of equal gaps. */
function Guide(props: { guide: SnapGuide; zoom: number }): ReactElement {
  const { guide, zoom } = props;
  const across = guide.axis === 'x';
  let d = '';
  if (guide.kind === 'align')
    d = across
      ? `M${guide.at} ${guide.from}V${guide.to}`
      : `M${guide.from} ${guide.at}H${guide.to}`;
  else {
    const t = TICK / zoom;
    for (const g of guide.gaps)
      d += across
        ? `M${g.start} ${g.at}H${g.end}M${g.start} ${g.at - t}v${2 * t}M${g.end} ${g.at - t}v${2 * t}`
        : `M${g.at} ${g.start}V${g.end}M${g.at - t} ${g.start}h${2 * t}M${g.at - t} ${g.end}h${2 * t}`;
  }
  return (
    <path
      d={d}
      fill='none'
      stroke='var(--ds-guide)'
      strokeWidth={1}
      vectorEffect='non-scaling-stroke'
    />
  );
}

/** A resize handle: a small square, the same size on screen at every
 *  zoom, white with the selection colour round it. */
function Handle(props: { mark: HandleMark; zoom: number }): ReactElement {
  const { mark, zoom } = props;
  const side = HANDLE / zoom;
  return (
    <rect
      data-handle={mark.handle}
      x={mark.x - side / 2}
      y={mark.y - side / 2}
      width={side}
      height={side}
      rx={1.5 / zoom}
      fill='var(--ds-surface)'
      stroke='var(--ds-selection)'
      strokeWidth={1.5}
      vectorEffect='non-scaling-stroke'
    />
  );
}

/** The overlay, as SVG elements for the canvas's transformed group. */
export function OverlayLayer(props: { overlay: Overlay }): ReactElement {
  const { overlay } = props;
  const { zoom, marquee } = overlay;
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: the overlay holds nothing that takes focus
    <g className='ds-overlay' pointerEvents='none' aria-hidden='true'>
      {overlay.hover ? (
        <OutlineShape outline={overlay.hover} zoom={zoom} hover />
      ) : null}
      {overlay.drop ? <DropTarget outline={overlay.drop} zoom={zoom} /> : null}
      {overlay.selection.map(o => (
        <OutlineShape
          key={`${o.kind}:${o.id}`}
          outline={o}
          zoom={zoom}
          hover={false}
        />
      ))}
      {marquee ? (
        <rect
          className='ds-marquee'
          x={marquee.x}
          y={marquee.y}
          width={marquee.w}
          height={marquee.h}
          fill='var(--ds-selection)'
          fillOpacity={0.08}
          stroke='var(--ds-selection)'
          strokeWidth={1}
          vectorEffect='non-scaling-stroke'
        />
      ) : null}
      {overlay.guides.length > 0 ? (
        <g className='ds-guides'>
          {overlay.guides.map((g, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: guides have no ids, and are drawn again whole when they change
            <Guide key={i} guide={g} zoom={zoom} />
          ))}
        </g>
      ) : null}
      {overlay.connect ? (
        <ConnectLayer marks={overlay.connect} zoom={zoom} />
      ) : null}
      <g className='ds-handles'>
        {overlay.handles.map(m => (
          <Handle key={m.handle} mark={m} zoom={zoom} />
        ))}
      </g>
    </g>
  );
}

/** Arrowhead of the edge being drawn, in canvas units: the default flow
 *  edge's solid triangle. */
const HEAD_LENGTH = 12;
const HEAD_HALF = 6;

/** What connecting draws: the line of the edge being drawn with its
 *  arrowhead, an outline round the node it would end at, the connection
 *  points shown (filled where the end snapped), and the handles at the
 *  ends of the selected edge. Points and handles are the same size on
 *  screen at every zoom; nothing fades. */
function ConnectLayer(props: {
  marks: ConnectMarks;
  zoom: number;
}): ReactElement {
  const { marks, zoom } = props;
  const line = marks.preview;
  let head = '';
  if (line && marks.head && line.length >= 2) {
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
    <g className='ds-connect'>
      {marks.target ? (
        <OutlineShape
          outline={{ kind: 'node', id: '', box: marks.target }}
          zoom={zoom}
          hover={false}
        />
      ) : null}
      {line ? (
        <g className='ds-connect-preview'>
          <path
            d={line
              .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
              .join('')}
            fill='none'
            stroke='var(--ds-selection)'
            strokeWidth={STROKE}
            strokeLinejoin='round'
            vectorEffect='non-scaling-stroke'
          />
          {head ? <path d={head} fill='var(--ds-selection)' /> : null}
        </g>
      ) : null}
      {marks.ports.map(p => (
        <circle
          key={`${p.id}\n${p.port}`}
          data-port={p.port}
          data-node={p.id}
          cx={p.x}
          cy={p.y}
          r={r}
          fill={p.active ? 'var(--ds-selection)' : 'var(--ds-surface)'}
          stroke='var(--ds-selection)'
          strokeWidth={1.5}
          vectorEffect='non-scaling-stroke'
        />
      ))}
      {marks.ends.map(m => (
        <rect
          key={m.end}
          data-end={m.end}
          x={m.x - r}
          y={m.y - r}
          width={2 * r}
          height={2 * r}
          rx={1.5 / zoom}
          fill='var(--ds-surface)'
          stroke='var(--ds-selection)'
          strokeWidth={1.5}
          vectorEffect='non-scaling-stroke'
        />
      ))}
    </g>
  );
}

/** The frame a drag would drop into: its outline drawn heavier, with a
 *  faint wash, in the selection colour. */
function DropTarget(props: { outline: Outline; zoom: number }): ReactElement {
  const { outline, zoom } = props;
  if (outline.kind === 'edge') return <g />;
  const { box } = outline;
  return (
    <rect
      className='ds-drop'
      x={box.x}
      y={box.y}
      width={box.w}
      height={box.h}
      rx={RADIUS / zoom}
      fill='var(--ds-selection)'
      fillOpacity={0.06}
      stroke='var(--ds-selection)'
      strokeWidth={2.5}
      vectorEffect='non-scaling-stroke'
    />
  );
}
