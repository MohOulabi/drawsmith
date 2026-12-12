// What the editor draws over the diagram, drawn with React: the overlay
// laid out by `layOutOverlay` (`@drawsmith/dom/overlay`), whose records are
// the library's look of every item, each record an element of its tag
// with its keys as props. A page with no framework draws the same records
// with `drawOverlays`, so both write the same markup.
//
// A host may give an overlay a class and a function that draws each of
// its items (`OverlayLooks`, said by the components in overlays.tsx):
// what the function returns goes in a group at the item's place with the
// overlay's name and the item's state words. Nothing here takes a
// pointer; the session finds every press itself.

import type { Rect } from '@drawsmith/core';
import type { Overlay } from '@drawsmith/dom/edit';
import {
  layOutOverlay,
  type OverlayEntry,
  type OverlayPiece,
  type OverlayRecord,
  type OverlayTspan,
  sameRecord,
} from '@drawsmith/dom/overlay';
import {
  createElement,
  Fragment,
  type JSX,
  memo,
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from 'react';
import type { OverlayLook, OverlayLooks } from './overlays';

/** Keys of a record that are not props. */
const NOT_PROPS: ReadonlySet<string> = new Set([
  'type',
  'key',
  'children',
  'text',
  'fade',
]);

/** A record's props, in its own order. */
function propsOf(
  record: OverlayRecord | OverlayTspan
): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const name in record)
    if (!NOT_PROPS.has(name))
      props[name] = (record as unknown as Record<string, unknown>)[name];
  return props;
}

/** A circle that fades in and out once where it is first drawn, and is
 *  simply shown for a reader who prefers reduced motion. */
function Fading(props: {
  record: OverlayRecord & { type: 'circle' };
}): ReactElement {
  const ref = useRef<SVGCircleElement>(null);
  const duration = props.record.fade ?? 0;
  useLayoutEffect(() => {
    const el = ref.current;
    const win = el?.ownerDocument.defaultView;
    if (
      !el?.animate ||
      duration <= 0 ||
      win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const a = el.animate([{ opacity: 0 }, { opacity: 0.6 }, { opacity: 0 }], {
      duration,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
    return () => a.cancel();
  }, [duration]);
  return <circle ref={ref} {...propsOf(props.record)} />;
}

/** One record as an element. Memoised, so a selection of hundreds redraws
 *  only the outlines that moved. */
const RecordElement = memo(
  function RecordElement(props: {
    record: OverlayRecord | OverlayTspan;
  }): ReactElement {
    const { record } = props;
    if (record.type === 'circle' && record.fade)
      return <Fading record={record} />;
    let children: ReactNode;
    if ('children' in record && record.children)
      children = record.children.map((r, i) => (
        <RecordElement key={r.key ?? i} record={r} />
      ));
    else if ('text' in record) children = record.text;
    return createElement(
      record.type as keyof JSX.IntrinsicElements,
      propsOf(record),
      children
    );
  },
  (a, b) => sameRecord(a.record, b.record)
);

/** The library's look of an item: its records, as one element. */
function ownOf(piece: OverlayPiece): ReactElement {
  const [only, ...more] = piece.own;
  if (only && more.length === 0)
    return <RecordElement key={piece.key} record={only} />;
  return (
    <Fragment key={piece.key}>
      {piece.own.map((r, i) => (
        <RecordElement key={r.key ?? i} record={r} />
      ))}
    </Fragment>
  );
}

/** One item: the library's look, or with a host's function what it
 *  returns, in a group at the item's place carrying the item's marks. */
function pieceOf(
  piece: OverlayPiece,
  looks: OverlayLooks | undefined
): ReactElement {
  const own = ownOf(piece);
  const look = looks?.[piece.name] as
    | OverlayLook<Record<string, unknown>>
    | undefined;
  if (!look?.render) return own;
  const out = look.render({ ...piece.item, default: own });
  if (out === own) return own;
  return (
    <g
      key={piece.key}
      className={look.className}
      data-drawsmith-overlay={piece.name}
      data-drawsmith-state={piece.state}
      // A kind's handle keeps its name whatever is drawn for it.
      data-drawsmith-handle={
        piece.name === 'kindHandles'
          ? (piece.item as { name?: string }).name
          : undefined
      }
      transform={piece.place}
    >
      {out}
    </g>
  );
}

/** What `entry` draws. */
function entryOf(
  entry: OverlayEntry,
  looks: OverlayLooks | undefined
): ReactElement {
  if (entry.type === 'item') return pieceOf(entry, looks);
  if (entry.type === 'set')
    return (
      <g key={entry.key} className={entry.className}>
        {entry.entries.map(e => entryOf(e, looks))}
      </g>
    );
  return <RecordElement key={entry.key} record={entry} />;
}

/** The overlay, as SVG elements for the canvas's transformed group. With
 *  an `area`, the part of a large diagram drawn, outlines of the selection
 *  outside it are left out, as the items they go round are. With `looks`,
 *  what a host said of each overlay: a class, a function that draws its
 *  items, and which are removed. */
export function OverlayLayer(props: {
  overlay: Overlay;
  area?: Rect | null;
  looks?: OverlayLooks;
}): ReactElement {
  const { overlay, area, looks } = props;
  const entries = layOutOverlay(overlay, { changes: looks, area });
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: the overlay holds nothing that takes focus
    <g className='drawsmith-overlay' pointerEvents='none' aria-hidden='true'>
      {entries.map(e => entryOf(e, looks))}
    </g>
  );
}
