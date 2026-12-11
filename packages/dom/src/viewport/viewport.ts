// Pan, zoom and fit for an element, with no framework. The controller owns
// the viewport and the input that moves it; the host draws it, for example
// as `transform="translate(x y) scale(zoom)"` on an SVG group, from a
// listener that is called at most once per animation frame.

import {
  canPan,
  clampView,
  type Frame,
  fitView,
  lowestZoom,
  overflow,
  type Point,
  type ReadingStart,
  type Rect,
  readableView,
  type Size,
  touchActionFor,
  type Viewport,
  type ViewportMode,
  wheelPixels,
  wheelZoomFactor,
  zoomAbout,
} from './math';

export type ViewportElement = HTMLElement | SVGElement;

export interface ViewportOptions {
  /** `embedded` (default) shares the wheel with the page; `full-page` takes
   *  every wheel event. */
  mode?: ViewportMode;
  /** The content's bounds, in content coordinates. Without them the view
   *  cannot fit or clamp. */
  bounds?: Rect | null;
  /** The starting viewport. Without one the view fits the bounds as soon as
   *  the element has a size. */
  initial?: Viewport;
  /** Space around the content when fitted or scrolled to an edge, in pixels.
   *  Default 24. */
  padding?: number;
  /** Default 0.1. A content too large to be shown whole at this zoom lowers
   *  it to the zoom that fits, so "fit" always shows everything. */
  minZoom?: number;
  /** Default 8. */
  maxZoom?: number;
  /** Fitting never zooms in beyond this, so a small diagram is not blown up.
   *  Default 1. */
  fitMaxZoom?: number;
  /** Animate fit and keyboard zoom steps, unless the user prefers reduced
   *  motion. Default true. */
  animate?: boolean;
  /** How long such a glide takes, in milliseconds. Default 200. */
  glide?: number;
  /** Arrows, + and -, 0 and 1 while the element has focus. Default true. */
  keyboard?: boolean;
  /** How far a mouse or pen moves before a press becomes a pan, in pixels;
   *  touch uses twice this. Default 4. */
  dragThreshold?: number;
  /** Return false to leave a press alone, for example one on a node the
   *  editor drags. A second finger still joins a pinch. */
  canDrag?: (event: PointerEvent) => boolean;
  /** For an element set in a page that scrolls: the wheel and a swipe over
   *  it scroll the page until it is pressed (a click, or a tap of a
   *  finger). From then on it pans as `mode` says, until Escape or a
   *  press outside it gives the page its scroll back. A zoom gesture
   *  (Ctrl or Cmd with the wheel, a pinch) always zooms. While it is on,
   *  the element carries `data-drawsmith-press-to-pan`, and
   *  `data-drawsmith-engaged` while it pans, for a page to show a hint.
   *  Default false. */
  pressToPan?: boolean;
  /** The least zoom of the opening view: the first fit, and a fit asked
   *  for with `opening`. Content that view would show smaller opens at
   *  this zoom instead, its top at the top and its reading start (the
   *  left, or the right where the page round the element reads right to
   *  left) at that side, and the person pans to the rest. Any other fit
   *  shows the whole content. Absent or 0: every fit shows the whole
   *  content. */
  readableZoom?: number;
}

export interface ZoomOptions {
  /** The point that stays still, in client coordinates (as on a mouse
   *  event). Default: the element's centre. */
  at?: Point;
  animate?: boolean;
}

export interface MoveOptions {
  animate?: boolean;
}

/** Pan, zoom and fit of one element: an editing session's `viewport`. */
export interface ViewportController {
  /** The current viewport. */
  get(): Viewport;
  /** Moves to a viewport, clamped to the limits; with `animate` (unless
   *  the user prefers reduced motion) it glides there as `fit` does.
   *  Gives the viewport it moves to, as clamped. */
  set(view: Viewport, options?: MoveOptions): Viewport;
  /** Shows the whole content; it stays fitted through resizes until the
   *  user moves it. With `opening`, it shows the opening view instead
   *  (see `ViewportOptions.readableZoom`), which resizes keep in the same
   *  way. */
  fit(options?: { animate?: boolean; opening?: boolean }): void;
  zoomTo(zoom: number, options?: ZoomOptions): void;
  zoomBy(factor: number, options?: ZoomOptions): void;
  /** Moves the content by (dx, dy) element pixels; with `animate`
   *  (unless the user prefers reduced motion) it glides there. */
  panBy(dx: number, dy: number, options?: MoveOptions): void;
  /** New content bounds; a fitted view fits them. With `animate` (unless
   *  the user prefers reduced motion) it glides there, and bounds that
   *  change again on the way, as a diagram growing line by line does, bend
   *  the glide rather than restart it. With `keep` the view stays where it
   *  is, and a fitted view stops being the fitted one only when the bounds
   *  differ from those it fitted. */
  setBounds(
    bounds: Rect | null,
    options?: MoveOptions & { keep?: boolean }
  ): void;
  /** Whether the view is still the fitted one. It stops being so only
   *  when its pan or zoom changes, or when `setBounds` with `keep` gives
   *  other bounds. */
  isFitted(): boolean;
  /** A client point (as on a mouse event) in content coordinates. */
  toCanvas(clientX: number, clientY: number): Point;
  /** A content point in client coordinates. */
  toClient(x: number, y: number): Point;
  /** The part of the content the element shows, in content coordinates.
   *  Reads no layout, so it is cheap enough to ask every frame. */
  visibleRect(): Rect;
  /** Called at most once per frame after the viewport changes. */
  subscribe(listener: (view: Viewport) => void): () => void;
  /** Removes every listener and observer and restores the element. */
  destroy(): void;
  /** Follows a pointer already down whose press the viewport left alone,
   *  so that the next pointer down pinches with it. */
  adoptPointer(id: number, clientX: number, clientY: number): void;
  /** Takes other limits, padding, drag threshold or glide in place: the
   *  view is fitted again if it was fitted, else kept within the new
   *  limits. */
  setOptions(
    options: Pick<
      ViewportOptions,
      | 'padding'
      | 'minZoom'
      | 'maxZoom'
      | 'dragThreshold'
      | 'glide'
      | 'readableZoom'
    >
  ): void;
}

/** A positive finite number, else 0. */
function positive(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

/** Wheel events further apart than this start a new gesture, in ms. */
const WHEEL_GESTURE_GAP = 200;
const KEY_PAN = 40;
const KEY_ZOOM = 1.25;
/** How briskly a fitted view follows bounds that change, as the angular
 *  frequency of a critically damped spring, per second: it settles in
 *  about half a second and never overshoots, and a jump of 300 pixels is
 *  spread so that no frame moves more than about 17. */
const FOLLOW_RATE = 6;

/** Safari's trackpad pinch, which is not in the DOM types. */
interface GestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

interface Press {
  id: number;
  /** Where the press started, in element coordinates. */
  start: Point;
  last: Point;
  /** True once it moved past the threshold: it is a pan, not a click. */
  moved: boolean;
}

/** Pan, zoom and fit on `element`, told to the host at most once a frame.
 *  Exported from the main entry for the bindings and for the editing
 *  entry, which reaches it by the package's name so a page holds one copy;
 *  not for hosts. @internal */
export function createViewport(
  element: ViewportElement,
  options: ViewportOptions = {}
): ViewportController {
  const mode = options.mode ?? 'embedded';
  let padding = options.padding ?? 24;
  let minZoom = options.minZoom ?? 0.1;
  let maxZoom = options.maxZoom ?? 8;
  const fitMaxZoom = options.fitMaxZoom ?? 1;
  let threshold = options.dragThreshold ?? 4;
  let glide = options.glide ?? 200;
  const win = element.ownerDocument.defaultView ?? window;
  const listeners = new Set<(view: Viewport) => void>();
  const abort = new AbortController();
  const { signal } = abort;

  let bounds = options.bounds ?? null;
  let size = measure();
  let view: Viewport = options.initial ?? { x: 0, y: 0, zoom: 1 };
  // A view with no initial value is fitted, even before it can be computed:
  // it fits for real once the element has a size.
  let fitted = !options.initial;
  // The least zoom of the opening view, whether the fitted view is that
  // view (the first fit is), and whether it shows only part of the
  // content, which the reader may then scroll.
  let readable = positive(options.readableZoom);
  let opening = true;
  let partial = false;
  let frameId = 0;
  let animationId = 0;

  // The wheel gesture in progress and who it belongs to.
  let wheelOwner: 'diagram' | 'page' | null = null;
  let wheelLast = 0;
  let pageWheelLast = 0;
  let gestureZoom: number | null = null;

  const pointers = new Map<number, Point>();
  let press: Press | null = null;
  let pinch: { distance: number; mid: Point } | null = null;

  const savedTouchAction = element.style.touchAction;
  // With `pressToPan`, whether the element has been pressed and pans, and
  // the finger whose touch may be a tap that engages it.
  const pressToPan = options.pressToPan === true;
  let engaged = !pressToPan;
  let tap: { id: number; x: number; y: number } | null = null;
  if (pressToPan) element.setAttribute('data-drawsmith-press-to-pan', '');
  const addedTabIndex =
    options.keyboard !== false && !element.hasAttribute('tabindex');
  if (addedTabIndex) element.setAttribute('tabindex', '0');

  /** Where reading starts round the element: its right where the page
   *  around it reads right to left. The element's own direction is not
   *  asked, since a drawing sets its own to left to right. */
  function readingStart(): ReadingStart {
    const around = element.parentElement ?? element;
    return win.getComputedStyle?.(around).direction === 'rtl'
      ? 'right'
      : 'left';
  }

  /** The lowest zoom allowed now: the minimum, or the fitting zoom of
   *  content too large to be seen whole at the minimum. */
  function floor(): number {
    return lowestZoom(minZoom, bounds, size, padding);
  }

  function frame(): Frame {
    return { bounds, size, padding, mode, minZoom: floor(), maxZoom };
  }

  /** The element's inner size. `clientWidth` is rounded to whole pixels,
   *  so a box 243.45 pixels high would be fitted as 243 and drawn a little
   *  smaller than the same picture scaled by CSS (as a page rendered on a
   *  server shows it before the viewport starts). Where the two agree to
   *  within a pixel there is no border, and the exact size is used. */
  function measure(): Size {
    const r = element.getBoundingClientRect();
    const exact = (client: number, box: number): number =>
      Math.abs(box - client) < 1 ? box : client || box;
    return {
      width: exact(element.clientWidth, r.width) || 0,
      height: exact(element.clientHeight, r.height) || 0,
    };
  }

  /** A client point relative to the element's content box. The element
   *  itself is never transformed by us, so its rectangle is trustworthy. */
  function local(clientX: number, clientY: number): Point {
    const r = element.getBoundingClientRect();
    return {
      x: clientX - r.left - element.clientLeft,
      y: clientY - r.top - element.clientTop,
    };
  }

  function center(): Point {
    return { x: size.width / 2, y: size.height / 2 };
  }

  function schedule(): void {
    if (!frameId) frameId = win.requestAnimationFrame(flush);
  }

  /** The touch-action for now: a swipe is the page's until the element
   *  is engaged. */
  function touchAction(): string {
    return engaged ? touchActionFor(view, frame()) : 'pan-x pan-y';
  }

  /** Engages the element (it pans) or gives the page its scroll back. */
  function engage(next: boolean): void {
    if (!pressToPan || engaged === next) return;
    engaged = next;
    if (next) element.setAttribute('data-drawsmith-engaged', '');
    else element.removeAttribute('data-drawsmith-engaged');
    element.style.touchAction = touchAction();
  }

  function flush(): void {
    frameId = 0;
    element.style.touchAction = touchAction();
    for (const fn of listeners) fn(view);
  }

  /** Tells the listeners now. An animation step already runs in a frame;
   *  asking for another to tell them would draw only every other frame. */
  function flushNow(): void {
    if (frameId) win.cancelAnimationFrame(frameId);
    flush();
  }

  /** Sets the view. It stops being the fitted one only when its pan or
   *  zoom changes: a press or a drag that moves nothing keeps it fitted. */
  function commit(next: Viewport, keepFitted = false): void {
    const clamped = clampView(next, frame());
    if (
      !keepFitted &&
      (clamped.x !== view.x ||
        clamped.y !== view.y ||
        clamped.zoom !== view.zoom)
    )
      fitted = false;
    view = clamped;
    schedule();
  }

  // A fitted view following bounds that change: where it is heading and
  // how fast it is moving (x and y in pixels, the zoom on a log scale, per
  // second), so a new target bends the path instead of starting over.
  let followTarget: Viewport | null = null;
  let velocity = { x: 0, y: 0, z: 0 };
  let followLast = 0;

  function stopAnimation(): void {
    if (animationId) win.cancelAnimationFrame(animationId);
    animationId = 0;
    followTarget = null;
    velocity = { x: 0, y: 0, z: 0 };
  }

  function reducedMotion(): boolean {
    return !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  /** Moves to `target` (already clamped), smoothly when allowed. The zoom is
   *  interpolated on a log scale so zooming in and out feel the same. */
  function moveTo(target: Viewport, animate: boolean, keepFitted: boolean) {
    stopAnimation();
    const there =
      target.x === view.x && target.y === view.y && target.zoom === view.zoom;
    if (
      there ||
      !animate ||
      options.animate === false ||
      glide <= 0 ||
      reducedMotion()
    ) {
      commit(target, keepFitted);
      return;
    }
    const from = view;
    const t0 = win.performance.now();
    if (!keepFitted) fitted = false;
    const step = (now: number): void => {
      const t = Math.min(1, (now - t0) / glide);
      const e = 1 - (1 - t) ** 3;
      if (t >= 1) {
        animationId = 0;
        view = target;
      } else {
        animationId = win.requestAnimationFrame(step);
        view = {
          x: from.x + (target.x - from.x) * e,
          y: from.y + (target.y - from.y) * e,
          zoom: from.zoom * (target.zoom / from.zoom) ** e,
        };
      }
      flushNow();
    };
    animationId = win.requestAnimationFrame(step);
  }

  /** Glides a fitted view towards `target` on a critically damped spring,
   *  keeping its speed when the target changes on the way. */
  function follow(target: Viewport): void {
    if (options.animate === false || reducedMotion()) {
      stopAnimation();
      commit(target, true);
      return;
    }
    if (followTarget === null) {
      stopAnimation();
      followLast = 0;
      animationId = win.requestAnimationFrame(stepFollow);
    }
    followTarget = target;
  }

  function stepFollow(now: number): void {
    const target = followTarget;
    if (!target) return;
    // Seconds since the last step, with a long pause counted as a short
    // one so a stalled page does not fling the view.
    const dt = followLast
      ? Math.min(Math.max((now - followLast) / 1000, 0), 0.05)
      : 1 / 60;
    followLast = now;
    const k = FOLLOW_RATE;
    const spring = (at: number, to: number, speed: number): number[] => {
      const v = speed + (-2 * k * speed - k * k * (at - to)) * dt;
      return [at + v * dt, v];
    };
    const [x, vx] = spring(view.x, target.x, velocity.x) as [number, number];
    const [y, vy] = spring(view.y, target.y, velocity.y) as [number, number];
    const [z, vz] = spring(
      Math.log(view.zoom),
      Math.log(target.zoom),
      velocity.z
    ) as [number, number];
    // Within half a pixel, and a zoom off by less than a pixel across a
    // thousand: the rest is not seen, and waiting for it keeps frames busy.
    const near =
      Math.abs(x - target.x) < 0.5 &&
      Math.abs(y - target.y) < 0.5 &&
      Math.abs(z - Math.log(target.zoom)) < 5e-4 &&
      Math.abs(vx) + Math.abs(vy) < 20 &&
      Math.abs(vz) < 2e-2;
    if (near) {
      view = target;
      followTarget = null;
      velocity = { x: 0, y: 0, z: 0 };
      animationId = 0;
    } else {
      view = { x, y, zoom: Math.exp(z) };
      velocity = { x: vx, y: vy, z: vz };
      animationId = win.requestAnimationFrame(stepFollow);
    }
    flushNow();
  }

  /** Fits the bounds: at once, by the usual animation, or, for bounds
   *  that keep changing, by following them. */
  function fitNow(animate: boolean | 'follow'): void {
    fitted = true;
    partial = false;
    if (!bounds) return;
    const whole = fitView(bounds, size, padding, floor(), maxZoom, fitMaxZoom);
    // An element with no size yet: stay fitted and fit on the first resize.
    if (!whole) return;
    const next =
      opening && readable > 0
        ? readableView(
            bounds,
            size,
            padding,
            whole,
            readable,
            readingStart(),
            floor(),
            maxZoom
          )
        : whole;
    partial = next !== whole;
    const target = clampView(next, frame());
    if (animate === 'follow') follow(target);
    else moveTo(target, animate, true);
  }

  function zoomAt(zoom: number, at: Point, animate = false): void {
    const next = zoomAbout(view, zoom, at.x, at.y, floor(), maxZoom);
    moveTo(clampView(next, frame()), animate, false);
  }

  function pan(dx: number, dy: number, o?: MoveOptions): void {
    const next = { ...view, x: view.x + dx, y: view.y + dy };
    moveTo(clampView(next, frame()), o?.animate ?? false, false);
  }

  // Wheel and trackpad.

  function onWheel(e: WheelEvent): void {
    // Safari reports its pinch as gesture events; ignore anything mixed in.
    if (gestureZoom !== null) {
      e.preventDefault();
      return;
    }
    const now = Date.now();
    if (now - wheelLast > WHEEL_GESTURE_GAP) wheelOwner = null;
    wheelLast = now;
    const d = wheelPixels(e, size);
    // Ctrl+wheel is a trackpad pinch in Chrome and Firefox, or a mouse wheel
    // with Ctrl or Cmd held: always a zoom, never the page's.
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      wheelOwner = 'diagram';
      stopAnimation();
      zoomAt(view.zoom * wheelZoomFactor(d.y), local(e.clientX, e.clientY));
      return;
    }
    // Not pressed yet: the page scrolls.
    if (!engaged) return;
    if (mode === 'full-page') {
      e.preventDefault();
      pan(-d.x, -d.y);
      return;
    }
    if (d.x === 0 && d.y === 0) return;
    // A gesture belongs to whoever takes its first event, as with nested
    // scroll containers: the diagram if it can move along the swipe's main
    // axis, otherwise the page. A page scroll that carries the diagram under
    // the pointer stays the page's, and a diagram scrolled to its edge
    // does not hand the rest of a fling to the page.
    // A fitted view shows the whole diagram, or is on its way to it as a
    // diagram that grows is followed: there is nothing to scroll to, even
    // while the glide leaves part of it out for a moment.
    if (!wheelOwner) {
      const along = Math.abs(d.x) > Math.abs(d.y);
      const pageBusy = now - pageWheelLast < WHEEL_GESTURE_GAP;
      wheelOwner =
        !pageBusy &&
        (!fitted || partial) &&
        canPan(view, frame(), along ? -d.x : 0, along ? 0 : -d.y)
          ? 'diagram'
          : 'page';
    }
    if (wheelOwner === 'page') return;
    e.preventDefault();
    // Scroll only along the axes that scroll, as a scroll container would.
    const [ox, oy] = overflow(view, frame());
    pan(ox ? -d.x : 0, oy ? -d.y : 0);
  }

  /** Remembers when the page last scrolled under a wheel elsewhere. Passive,
   *  so it never slows the page's own scrolling. */
  function onWindowWheel(e: WheelEvent): void {
    if (!(e.target instanceof Node && element.contains(e.target))) {
      pageWheelLast = Date.now();
    }
  }

  function onGestureStart(event: Event): void {
    const e = event as GestureEvent;
    e.preventDefault();
    // On iOS the same pinch also arrives as touches, handled below.
    if (pointers.size > 0) return;
    stopAnimation();
    gestureZoom = view.zoom;
  }

  function onGestureChange(event: Event): void {
    const e = event as GestureEvent;
    e.preventDefault();
    if (gestureZoom === null) return;
    zoomAt(gestureZoom * e.scale, local(e.clientX, e.clientY));
  }

  function onGestureEnd(event: Event): void {
    event.preventDefault();
    gestureZoom = null;
  }

  // Pointers: drag to pan, two fingers to pinch.

  function onPointerDown(e: PointerEvent): void {
    if (!engaged) {
      // A finger may be starting a swipe of the page: only a tap engages,
      // and until then the viewport leaves the touch alone.
      if (e.pointerType === 'touch') {
        if (pointers.size === 0)
          tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      engage(true);
    }
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    if (pointers.size === 0 && options.canDrag && !options.canDrag(e)) return;
    // The middle button would start the browser's autoscroll.
    if (e.button === 1) e.preventDefault();
    stopAnimation();
    const p = local(e.clientX, e.clientY);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      press = { id: e.pointerId, start: p, last: p, moved: false };
    } else if (pointers.size === 2) {
      startPinch();
      for (const id of pointers.keys()) capture(id);
    }
  }

  function startPinch(): void {
    const [a, b] = [...pointers.values()];
    if (!a || !b) return;
    pinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
    if (press) press.moved = true;
  }

  function capture(id: number): void {
    try {
      element.setPointerCapture(id);
    } catch {
      // The pointer is already gone; nothing to capture.
    }
  }

  function onPointerMove(e: PointerEvent): void {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e.clientX, e.clientY);
    pointers.set(e.pointerId, p);
    if (pinch) {
      const [a, b] = [...pointers.values()];
      if (!a || !b) return;
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const moved = {
        ...view,
        x: view.x + mid.x - pinch.mid.x,
        y: view.y + mid.y - pinch.mid.y,
      };
      const zoom = (view.zoom * distance) / pinch.distance;
      pinch = { distance, mid };
      commit(zoomAbout(moved, zoom, mid.x, mid.y, floor(), maxZoom));
      return;
    }
    if (!press || press.id !== e.pointerId) return;
    if (!press.moved) {
      const limit = e.pointerType === 'touch' ? threshold * 2 : threshold;
      if (Math.hypot(p.x - press.start.x, p.y - press.start.y) < limit) return;
      // Capture only now: capturing on press would retarget the click that
      // ends a plain press to this element instead of the node under it.
      press.moved = true;
      capture(e.pointerId);
      win.getSelection?.()?.removeAllRanges();
    }
    const { last } = press;
    press.last = p;
    // Like the wheel, a drag moves the content only along axes it overflows,
    // so a fitted embedded diagram stays put while the page scrolls.
    const [ox, oy] = overflow(view, frame());
    pan(ox ? p.x - last.x : 0, oy ? p.y - last.y : 0);
  }

  /** A finger lifted where it went down, with no swipe taken by the page,
   *  engages the element. */
  function onTapEnd(e: PointerEvent): void {
    if (!tap || tap.id !== e.pointerId) return;
    const near =
      Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < threshold * 2;
    tap = null;
    if (e.type === 'pointerup' && near) engage(true);
  }

  /** A press anywhere outside the element gives the page its scroll
   *  back. */
  function onPressAnywhere(e: PointerEvent): void {
    if (!engaged || !pressToPan) return;
    if (e.target instanceof Node && element.contains(e.target)) return;
    engage(false);
  }

  function onPointerEnd(e: PointerEvent): void {
    onTapEnd(e);
    if (!pointers.delete(e.pointerId)) return;
    const wasPan = press?.moved ?? false;
    if (pinch && pointers.size < 2) {
      pinch = null;
      // The finger left behind keeps panning from where it is.
      const [id, p] = [...pointers.entries()][0] ?? [];
      press =
        id === undefined || !p ? null : { id, start: p, last: p, moved: true };
    }
    if (pointers.size > 0) return;
    press = null;
    if (wasPan && e.type === 'pointerup') swallowClick();
  }

  /** A drag that ends over a node must not click it. The click follows the
   *  pointerup in the same task, so the guard is removed right after. */
  function swallowClick(): void {
    const stop = (e: Event): void => {
      e.stopPropagation();
      e.preventDefault();
    };
    win.addEventListener('click', stop, { capture: true, once: true, signal });
    win.setTimeout(() => {
      win.removeEventListener('click', stop, { capture: true });
    }, 0);
  }

  /** No text selection while a drag pans. */
  function onSelectStart(e: Event): void {
    if (press?.moved) e.preventDefault();
  }

  // Keyboard.

  /** Escape gives the page its scroll back, whatever else it does. */
  function onEscape(e: KeyboardEvent): void {
    if (e.key === 'Escape') engage(false);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const t = e.target;
    if (
      t !== element &&
      t instanceof HTMLElement &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    ) {
      return;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [KEY_PAN, 0],
      ArrowRight: [-KEY_PAN, 0],
      ArrowUp: [0, KEY_PAN],
      ArrowDown: [0, -KEY_PAN],
    };
    const arrow = arrows[e.key];
    if (arrow) {
      // An embedded diagram that cannot move lets the page scroll instead.
      if (!canPan(view, frame(), arrow[0], arrow[1])) return;
      pan(arrow[0], arrow[1]);
    } else if (e.key === '+' || e.key === '=') {
      zoomAt(view.zoom * KEY_ZOOM, center(), true);
    } else if (e.key === '-' || e.key === '_') {
      zoomAt(view.zoom / KEY_ZOOM, center(), true);
    } else if (e.key === '0') {
      opening = false;
      fitNow(true);
    } else if (e.key === '1') {
      zoomAt(1, center(), true);
    } else {
      return;
    }
    e.preventDefault();
  }

  // Size.

  function onResize(): void {
    const prev = size;
    size = measure();
    if (prev.width === size.width && prev.height === size.height) return;
    if (fitted) {
      // A fitted view on its way to new bounds (a diagram that grew, and
      // the element with it) carries on from where it is towards the new
      // fit, rather than jumping there.
      if (followTarget) fitNow('follow');
      else {
        const moving = animationId !== 0;
        stopAnimation();
        fitNow(moving);
      }
    } else if (prev.width > 0 && prev.height > 0) {
      // A view the user moved keeps the same content at its centre.
      commit({
        ...view,
        x: view.x + (size.width - prev.width) / 2,
        y: view.y + (size.height - prev.height) / 2,
      });
    } else {
      commit(view);
    }
  }

  const listen = (
    target: EventTarget,
    type: string,
    fn: (e: never) => void,
    passive: boolean
  ): void =>
    target.addEventListener(type, fn as EventListener, { passive, signal });

  // Non-passive where the event may be cancelled; the wheel listener returns
  // at once when the page owns the gesture.
  listen(element, 'wheel', onWheel, false);
  listen(win, 'wheel', onWindowWheel, true);
  listen(element, 'gesturestart', onGestureStart, false);
  listen(element, 'gesturechange', onGestureChange, false);
  listen(element, 'gestureend', onGestureEnd, false);
  listen(element, 'pointerdown', onPointerDown, false);
  // Moves and ends are watched on the window, so a press that leaves the
  // element before it becomes a drag is still followed.
  listen(win, 'pointermove', onPointerMove, true);
  listen(win, 'pointerup', onPointerEnd, true);
  listen(win, 'pointercancel', onPointerEnd, true);
  listen(win, 'selectstart', onSelectStart, false);
  if (options.keyboard !== false) listen(element, 'keydown', onKeyDown, false);
  if (pressToPan) {
    listen(win, 'pointerdown', onPressAnywhere, true);
    listen(element, 'keydown', onEscape, true);
  }

  const observer =
    typeof win.ResizeObserver === 'function'
      ? new win.ResizeObserver(onResize)
      : null;
  observer?.observe(element);

  if (fitted) fitNow(false);
  else commit(view);
  // The touch-action must be right before the first touch, not a frame late.
  element.style.touchAction = touchAction();

  return {
    get: () => view,
    set(next, o) {
      const target = clampView(next, frame());
      if (o?.animate) moveTo(target, true, false);
      else {
        stopAnimation();
        commit(target);
      }
      return target;
    },
    fit(o) {
      opening = o?.opening === true;
      fitNow(o?.animate ?? false);
    },
    zoomTo(zoom, o) {
      const at = o?.at ? local(o.at.x, o.at.y) : center();
      zoomAt(zoom, at, o?.animate ?? false);
    },
    zoomBy(factor, o) {
      const at = o?.at ? local(o.at.x, o.at.y) : center();
      zoomAt(view.zoom * factor, at, o?.animate ?? false);
    },
    panBy: pan,
    setBounds(next, o) {
      const same =
        next === bounds ||
        (!!next &&
          !!bounds &&
          next.x === bounds.x &&
          next.y === bounds.y &&
          next.w === bounds.w &&
          next.h === bounds.h);
      bounds = next;
      if (fitted && o?.keep) {
        if (same) return;
        stopAnimation();
        fitted = false;
        commit(view, true);
      } else if (fitted) fitNow(o?.animate ? 'follow' : false);
      else commit(view);
    },
    isFitted: () => fitted,
    toCanvas(clientX, clientY) {
      const p = local(clientX, clientY);
      return { x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom };
    },
    toClient(x, y) {
      const r = element.getBoundingClientRect();
      return {
        x: x * view.zoom + view.x + r.left + element.clientLeft,
        y: y * view.zoom + view.y + r.top + element.clientTop,
      };
    },
    visibleRect: () => ({
      x: -view.x / view.zoom,
      y: -view.y / view.zoom,
      w: size.width / view.zoom,
      h: size.height / view.zoom,
    }),
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    destroy() {
      abort.abort();
      observer?.disconnect();
      stopAnimation();
      if (frameId) win.cancelAnimationFrame(frameId);
      frameId = 0;
      listeners.clear();
      pointers.clear();
      element.style.touchAction = savedTouchAction;
      element.removeAttribute('data-drawsmith-press-to-pan');
      element.removeAttribute('data-drawsmith-engaged');
      if (addedTabIndex) element.removeAttribute('tabindex');
    },
    adoptPointer(id, clientX, clientY) {
      pointers.set(id, local(clientX, clientY));
    },
    setOptions(o) {
      padding = o.padding ?? padding;
      minZoom = o.minZoom ?? minZoom;
      maxZoom = o.maxZoom ?? maxZoom;
      threshold = o.dragThreshold ?? threshold;
      glide = o.glide ?? glide;
      if (o.readableZoom !== undefined) readable = positive(o.readableZoom);
      if (fitted) fitNow(false);
      else commit(clampView(view, frame()));
    },
  };
}
