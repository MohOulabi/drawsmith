// Which of the things drawn over the diagram are on. Each has a name, the
// same in `createEditor`'s `overlays`, in the canvas's components and in
// `data-drawsmith-overlay`. One that is off is not worked out, is not in
// the overlay the session hands out, and takes no press.

import type { ConnectOverlay } from './overlay';

/** Every overlay a session works out, by name. */
export const OVERLAY_NAMES = [
  /** The outline round each selected element, the one under the pointer,
   *  the entered group's and the ring of a walk by key. */
  'selection',
  /** The band over the selected row of a table or a class box. */
  'selectedRow',
  /** The selection rectangle. */
  'marquee',
  /** The lines and markers of a snap that holds. */
  'guides',
  /** The handles that resize, with the box round several. */
  'resizeHandles',
  /** The handle that turns the one selected node. */
  'rotateHandle',
  /** A selected line's end handles and bend handles, and the mark of a
   *  label placed by hand. */
  'lineHandles',
  /** The points a line starts from or lands on. */
  'connectPoints',
  /** The line being drawn, where it would land and what it would move. */
  'connectPreview',
  /** What a drag would drop into, the gap it would go into and the bar
   *  where it stops. */
  'dropMarks',
  /** What is being placed or dragged in. */
  'ghost',
  /** Each region's hairline and chip. */
  'regions',
  /** The handles a diagram kind shows by its things. */
  'kindHandles',
  /** The words by the pointer. */
  'hint',
  /** The ring of a long press. */
  'holdRing',
  /** The field over text being edited. */
  'textField',
] as const;

/** The name of an overlay. */
export type OverlayName = (typeof OVERLAY_NAMES)[number];

/** Which overlays are on: each on unless false. */
export type OverlayOptions = {
  readonly [K in OverlayName]?: boolean | undefined;
};

/** Every overlay, on or off. */
export type ShownOverlays = Readonly<Record<OverlayName, boolean>>;

/** Every overlay on: what a session starts with. */
export const ALL_OVERLAYS: ShownOverlays = Object.freeze(
  Object.fromEntries(OVERLAY_NAMES.map(n => [n, true]))
) as ShownOverlays;

/** What `options` says of every overlay; `ALL_OVERLAYS` itself when none
 *  is off. */
export function resolveOverlays(
  options: OverlayOptions | undefined
): ShownOverlays {
  if (!options || OVERLAY_NAMES.every(n => options[n] !== false))
    return ALL_OVERLAYS;
  return Object.fromEntries(
    OVERLAY_NAMES.map(n => [n, options[n] !== false])
  ) as ShownOverlays;
}

/** Whether two answers are the same for every overlay. */
export function sameOverlays(a: ShownOverlays, b: ShownOverlays): boolean {
  return a === b || OVERLAY_NAMES.every(n => a[n] === b[n]);
}

const NONE: readonly never[] = [];

/** What connecting draws with the overlays that are off left out: the
 *  same object when nothing is, and null when nothing is left. */
export function shownConnect(
  connect: ConnectOverlay | null,
  shown: ShownOverlays
): ConnectOverlay | null {
  if (!connect) return null;
  const { connectPoints, lineHandles, connectPreview } = shown;
  if (connectPoints && lineHandles && connectPreview) return connect;
  const ports = connectPoints ? connect.ports : NONE;
  const ends = lineHandles ? connect.ends : NONE;
  if (!connectPreview)
    return ports.length + ends.length === 0
      ? null
      : {
          ports,
          ends,
          preview: null,
          target: null,
          side: null,
          head: false,
          refused: null,
          slide: null,
        };
  return { ...connect, ports, ends };
}
