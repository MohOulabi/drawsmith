// The arithmetic of the viewport, kept free of the DOM so it can be tested on
// its own. A viewport maps content coordinates to element coordinates as
// `element = content * zoom + (x, y)`: the host draws it as
// `translate(x, y) scale(zoom)`.

/** Where the content is and how large: an element point is a content
 *  point times `zoom`, plus (`x`, `y`). */
export interface Viewport {
  /** Where the content's origin is on the element, in pixels, across. */
  x: number;
  /** Where the content's origin is on the element, in pixels, down. */
  y: number;
  /** Pixels per canvas unit: 1 is the natural size, 2 twice as large. */
  zoom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  width: number;
  height: number;
}

/**
 * How the viewport shares the wheel and touch with the page around it.
 * `embedded` behaves like a scroll container inside a page; `full-page` is a
 * canvas that fills the window and takes every wheel event.
 */
export const VIEWPORT_MODES = ['embedded', 'full-page'] as const;
/** One of `VIEWPORT_MODES`: `embedded` or `full-page`. */
export type ViewportMode = (typeof VIEWPORT_MODES)[number];

/** Everything the clamping rules need besides the viewport itself. */
export interface Frame {
  /** The content's bounds in content coordinates; null when unknown. */
  bounds: Rect | null;
  /** The element's size in pixels. */
  size: Size;
  /** Space kept around the content, in pixels. */
  padding: number;
  mode: ViewportMode;
  minZoom: number;
  maxZoom: number;
}

/** How much of the content stays on screen in full-page mode, in pixels. */
const KEEP_VISIBLE = 48;
/** Movements smaller than this, in pixels, do not count as movement. */
const EPSILON = 0.5;
/** Pixels per line when a wheel event counts in lines (Firefox's mouse). */
const LINE_HEIGHT = 16;
/** Zoom per pixel of wheel delta: exp(-deltaY / 100), as Chrome reports a
 *  trackpad pinch. */
const WHEEL_ZOOM_RATE = 0.01;
/** A mouse wheel notch reports around 100 pixels; capping it keeps one notch
 *  to a step of about 28 % instead of a jump. */
const WHEEL_ZOOM_CAP = 25;

export function clampZoom(zoom: number, min: number, max: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0)
    return Math.min(Math.max(1, min), max);
  return Math.min(Math.max(zoom, min), max);
}

/**
 * Zooms to `zoom` while the element point (px, py) stays where it is: the
 * content under the pointer before is under it after.
 */
export function zoomAbout(
  view: Viewport,
  zoom: number,
  px: number,
  py: number,
  min: number,
  max: number
): Viewport {
  const z = clampZoom(zoom, min, max);
  const k = z / view.zoom;
  return { x: px - (px - view.x) * k, y: py - (py - view.y) * k, zoom: z };
}

/**
 * The lowest zoom the view may take: the configured minimum, or less when
 * showing the whole content needs less. A very large diagram (a hundred
 * thousand units across) needs a zoom far below any sensible fixed floor
 * to be seen whole, and "fit" must still fit it. @internal
 */
export function lowestZoom(
  min: number,
  bounds: Rect | null,
  size: Size,
  padding: number
): number {
  if (!bounds || !(size.width > 0 && size.height > 0)) return min;
  const pad = Math.min(padding, size.width / 4, size.height / 4);
  const fit = Math.min(
    (size.width - 2 * pad) / Math.max(bounds.w, 1),
    (size.height - 2 * pad) / Math.max(bounds.h, 1)
  );
  return fit > 0 && fit < min ? fit : min;
}

/**
 * The viewport that shows `bounds` whole and centred in an element of `size`,
 * with `padding` around it, never zoomed in beyond `fitMax`. Returns null for
 * an element that has no size yet, so nothing divides by zero. @internal
 */
export function fitView(
  bounds: Rect,
  size: Size,
  padding: number,
  min: number,
  max: number,
  fitMax: number
): Viewport | null {
  if (!(size.width > 0 && size.height > 0)) return null;
  // Padding never takes more than half the element, so a tiny element still
  // gets a positive area to fit into.
  const pad = Math.min(padding, size.width / 4, size.height / 4);
  const w = Math.max(bounds.w, 1);
  const h = Math.max(bounds.h, 1);
  const zoom = clampZoom(
    Math.min((size.width - 2 * pad) / w, (size.height - 2 * pad) / h, fitMax),
    min,
    max
  );
  return {
    x: size.width / 2 - (bounds.x + bounds.w / 2) * zoom,
    y: size.height / 2 - (bounds.y + bounds.h / 2) * zoom,
    zoom,
  };
}

/** The size of a node's label in the default theme, in canvas units, which
 *  `readableZoom` reads a label size against when no theme says another.
 *  A test holds it equal to the default theme's. @internal */
export const DEFAULT_LABEL_SIZE = 14.5;

/**
 * The zoom at which a node's label, set at `labelSize` canvas units, is
 * `readable` pixels on screen, or 0 when `readable` is not a positive
 * number (the option is off). @internal
 */
export function readableZoom(
  readable: number | undefined,
  labelSize: number = DEFAULT_LABEL_SIZE
): number {
  if (typeof readable !== 'number' || !Number.isFinite(readable)) return 0;
  if (readable <= 0 || !(labelSize > 0)) return 0;
  return readable / labelSize;
}

/** Where the reading of a diagram starts: its left edge, or its right
 *  edge for a page read right to left. @internal */
export type ReadingStart = 'left' | 'right';

/**
 * The opening view of content that `fit`, its fitted view, shows smaller
 * than `least`: zoomed to `least` (within `min` and `max`), with the
 * content's top at the top and its reading start at that side, each
 * inside `padding`. An axis along which the content fits at that zoom
 * keeps it centred. Content the fit already shows at `least` or more
 * keeps the fit. @internal
 */
export function readableView(
  bounds: Rect,
  size: Size,
  padding: number,
  fit: Viewport,
  least: number,
  from: ReadingStart,
  min: number,
  max: number
): Viewport {
  if (!(least > 0) || fit.zoom >= least) return fit;
  const zoom = clampZoom(least, min, max);
  if (zoom <= fit.zoom) return fit;
  const pad = Math.min(padding, size.width / 4, size.height / 4);
  const across =
    bounds.w * zoom + 2 * pad <= size.width
      ? size.width / 2 - (bounds.x + bounds.w / 2) * zoom
      : from === 'right'
        ? size.width - pad - (bounds.x + bounds.w) * zoom
        : pad - bounds.x * zoom;
  const down =
    bounds.h * zoom + 2 * pad <= size.height
      ? size.height / 2 - (bounds.y + bounds.h / 2) * zoom
      : pad - bounds.y * zoom;
  return { x: across, y: down, zoom };
}

/** Whether content of `length` at `zoom`, with padding on both sides, is
 *  longer than an element side of `view` pixels. */
function longer(length: number, zoom: number, view: number, padding: number) {
  return (
    Math.max(length, 0) * zoom + 2 * Math.min(padding, view / 4) >
    view + EPSILON
  );
}

/**
 * The range the translation may take along one axis.
 *
 * Embedded: like a scroll container. Content longer than the element (with
 * padding) scrolls between its two padded edges. Shorter content stays
 * inside the padded element: it does not have to be centred, so a pinch can
 * keep the point between the fingers still while the diagram still fits.
 * Full page: the content moves freely as long as a strip of it stays on
 * screen.
 */
export function axisRange(
  start: number,
  length: number,
  zoom: number,
  view: number,
  padding: number,
  mode: ViewportMode
): [number, number] {
  const s = Math.max(length, 0) * zoom;
  const offset = start * zoom;
  if (mode === 'embedded') {
    const pad = Math.min(padding, view / 4);
    const a = view - pad - s - offset;
    const b = pad - offset;
    return a < b ? [a, b] : [b, a];
  }
  const keep = Math.min(KEEP_VISIBLE, s / 2, view / 2);
  return [keep - s - offset, view - keep - offset];
}

/** Brings a viewport within the zoom limits and the pan ranges. */
export function clampView(view: Viewport, frame: Frame): Viewport {
  const zoom = clampZoom(view.zoom, frame.minZoom, frame.maxZoom);
  const { bounds, size } = frame;
  const x = Number.isFinite(view.x) ? view.x : 0;
  const y = Number.isFinite(view.y) ? view.y : 0;
  if (!bounds || !(size.width > 0 && size.height > 0)) return { x, y, zoom };
  const [x0, x1] = axisRange(
    bounds.x,
    bounds.w,
    zoom,
    size.width,
    frame.padding,
    frame.mode
  );
  const [y0, y1] = axisRange(
    bounds.y,
    bounds.h,
    zoom,
    size.height,
    frame.padding,
    frame.mode
  );
  return {
    x: Math.min(Math.max(x, x0), x1),
    y: Math.min(Math.max(y, y0), y1),
    zoom,
  };
}

/**
 * Whether moving the content by (dx, dy) element pixels would move it at
 * all. This is the embedded mode's question "can the diagram scroll this
 * way?": when it cannot, the wheel event belongs to the page.
 */
export function canPan(
  view: Viewport,
  frame: Frame,
  dx: number,
  dy: number
): boolean {
  if (!frame.bounds) return frame.mode === 'full-page';
  // Content that fits on an axis may drift inside the element, but that is
  // not scrolling: the page keeps the wheel along that axis.
  const [ox, oy] = overflow(view, frame);
  const next = clampView(
    { ...view, x: view.x + (ox ? dx : 0), y: view.y + (oy ? dy : 0) },
    frame
  );
  return (
    Math.abs(next.x - view.x) > EPSILON || Math.abs(next.y - view.y) > EPSILON
  );
}

/** Which axes the content is longer than the element on, so that it
 *  scrolls along them. In full-page mode every axis pans. */
export function overflow(view: Viewport, frame: Frame): [boolean, boolean] {
  const { bounds, size, padding, mode } = frame;
  if (!bounds) return [false, false];
  if (mode === 'full-page') return [true, true];
  return [
    longer(bounds.w, view.zoom, size.width, padding),
    longer(bounds.h, view.zoom, size.height, padding),
  ];
}

/**
 * The `touch-action` the element needs before a touch starts. The browser
 * reads it at touchstart, so it has to describe what a one-finger gesture
 * should do in the current state:
 *
 * - full page, or content that can pan both ways: `none`, every touch is ours.
 * - content that can pan only sideways: `pan-y`, the page keeps vertical
 *   scrolling and a sideways drag pans the diagram (and the reverse).
 * - content that cannot pan at all: `pan-x pan-y`, one finger scrolls the
 *   page as if the diagram were an image.
 *
 * `pinch-zoom` is never allowed, so a pinch over the diagram zooms the
 * diagram and never the page.
 */
export function touchActionFor(view: Viewport, frame: Frame): string {
  if (frame.mode === 'full-page') return 'none';
  const [x, y] = overflow(view, frame);
  if (x && y) return 'none';
  if (x) return 'pan-y';
  if (y) return 'pan-x';
  return 'pan-x pan-y';
}

export interface WheelDelta {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
}

/**
 * A wheel event's movement in pixels. Lines and pages are converted, and a
 * mouse wheel turned with Shift (which some systems leave vertical) scrolls
 * sideways.
 */
export function wheelPixels(e: WheelDelta, size: Size): Point {
  const unitX =
    e.deltaMode === 1 ? LINE_HEIGHT : e.deltaMode === 2 ? size.width : 1;
  const unitY =
    e.deltaMode === 1 ? LINE_HEIGHT : e.deltaMode === 2 ? size.height : 1;
  let x = e.deltaX * unitX;
  let y = e.deltaY * unitY;
  if (e.shiftKey && x === 0) {
    x = y;
    y = 0;
  }
  return { x, y };
}

/** The zoom factor for a ctrl+wheel or trackpad pinch delta, in pixels. */
export function wheelZoomFactor(deltaY: number): number {
  const d = Math.min(Math.max(deltaY, -WHEEL_ZOOM_CAP), WHEEL_ZOOM_CAP);
  return Math.exp(-d * WHEEL_ZOOM_RATE);
}
