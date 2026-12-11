// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Rect, Viewport } from './math';
import {
  createViewport,
  type ViewportController,
  type ViewportOptions,
} from './viewport';

// happy-dom lays nothing out, so the element's size and position are set by
// hand, and animation frames and resize notifications are driven by the
// tests.

const LEFT = 10;
const TOP = 20;
const BOUNDS: Rect = { x: 0, y: 0, w: 400, h: 300 };

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let observers: FakeResizeObserver[];
let now: number;
let el: HTMLDivElement;
let size: { width: number; height: number };
let vp: ViewportController | null;

class FakeResizeObserver {
  callback: () => void;
  targets = new Set<Element>();
  constructor(callback: () => void) {
    this.callback = callback;
    observers.push(this);
  }
  observe(target: Element): void {
    this.targets.add(target);
  }
  disconnect(): void {
    this.targets.clear();
  }
  unobserve(): void {}
}

function resize(width: number, height: number): void {
  size = { width, height };
  for (const o of observers) if (o.targets.has(el)) o.callback();
}

function runFrames(time = 0): void {
  for (let i = 0; i < 100 && frames.size > 0; i++) {
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(time);
  }
}

function make(options: ViewportOptions = {}): ViewportController {
  vp = createViewport(el, {
    bounds: BOUNDS,
    animate: false,
    padding: 0,
    ...options,
  });
  return vp;
}

function wheel(init: WheelEventInit): WheelEvent {
  const e = new WheelEvent('wheel', {
    bubbles: true,
    cancelable: true,
    clientX: LEFT + 200,
    clientY: TOP + 150,
    ...init,
  });
  // happy-dom's WheelEvent drops the mouse fields from its init.
  Object.defineProperties(e, {
    ctrlKey: { value: !!init.ctrlKey },
    metaKey: { value: !!init.metaKey },
    shiftKey: { value: !!init.shiftKey },
    clientX: { value: init.clientX ?? LEFT + 200 },
    clientY: { value: init.clientY ?? TOP + 150 },
  });
  el.dispatchEvent(e);
  return e;
}

function pointer(
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {},
  target: EventTarget = el
): PointerEvent {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientX: LEFT + x,
    clientY: TOP + y,
    ...init,
  });
  target.dispatchEvent(e);
  return e;
}

function key(k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: k,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  el.dispatchEvent(e);
  return e;
}

/** The element point where content point (x, y) is drawn. */
function drawn(v: Viewport, x: number, y: number): [number, number] {
  return [x * v.zoom + v.x, y * v.zoom + v.y];
}

beforeEach(() => {
  frames = new Map();
  nextFrame = 0;
  observers = [];
  now = 1_000_000;
  vp = null;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frames.set(++nextFrame, fn);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  el = document.createElement('div');
  size = { width: 400, height: 300 };
  Object.defineProperty(el, 'clientWidth', { get: () => size.width });
  Object.defineProperty(el, 'clientHeight', { get: () => size.height });
  el.getBoundingClientRect = () =>
    ({
      left: LEFT,
      top: TOP,
      x: LEFT,
      y: TOP,
      width: size.width,
      height: size.height,
      right: LEFT + size.width,
      bottom: TOP + size.height,
      toJSON: () => ({}),
    }) as DOMRect;
  el.setPointerCapture = vi.fn();
  document.body.appendChild(el);
});

afterEach(() => {
  vp?.destroy();
  el.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fit and resize', () => {
  it('starts fitted when the element has a size', () => {
    const v = make({ padding: 0 }).get();
    expect(v.zoom).toBe(1);
    expect(drawn(v, 200, 150)).toEqual([200, 150]);
    expect(vp?.isFitted()).toBe(true);
  });

  it('waits for a zero-size element and fits once it gets a size', () => {
    size = { width: 0, height: 0 };
    const c = make({ padding: 0 });
    const v0 = c.get();
    expect([v0.x, v0.y, v0.zoom].every(Number.isFinite)).toBe(true);
    c.fit();
    expect([c.get().x, c.get().y, c.get().zoom].every(Number.isFinite)).toBe(
      true
    );
    resize(200, 150);
    expect(c.get().zoom).toBeCloseTo(0.5, 9);
    expect(drawn(c.get(), 200, 150)).toEqual([100, 75]);
  });

  it('stays fitted when a fitted view resizes', () => {
    const c = make({ padding: 0 });
    resize(800, 600);
    expect(c.isFitted()).toBe(true);
    expect(drawn(c.get(), 200, 150)).toEqual([400, 300]);
    resize(200, 150);
    expect(c.get().zoom).toBeCloseTo(0.5, 9);
  });

  it('stays fitted through a press and a drag that move nothing', () => {
    const c = make({ padding: 0 });
    const before = c.get();
    pointer('pointerdown', 100, 100);
    pointer('pointerup', 100, 100);
    expect(c.isFitted()).toBe(true);
    // The content fits, so a drag has nothing to pan.
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 130, 120);
    pointer('pointermove', 160, 140);
    pointer('pointerup', 160, 140);
    expect(c.get()).toEqual(before);
    expect(c.isFitted()).toBe(true);
    c.set(before);
    expect(c.isFitted()).toBe(true);
    c.set({ ...before, zoom: before.zoom * 2 });
    expect(c.isFitted()).toBe(false);
  });

  it('keeps the centre of a view the user moved', () => {
    const c = make({ mode: 'full-page', padding: 0 });
    c.set({ x: -100, y: -50, zoom: 2 });
    const before = c.toCanvas(LEFT + 200, TOP + 150);
    resize(600, 500);
    const after = c.toCanvas(LEFT + 300, TOP + 250);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(c.isFitted()).toBe(false);
  });

  it('refits when the bounds change while fitted', () => {
    const c = make({ padding: 0 });
    c.setBounds({ x: 0, y: 0, w: 800, h: 600 });
    expect(c.get().zoom).toBeCloseTo(0.5, 9);
  });

  it('fits content too large for the lowest zoom, and zooms out no further', () => {
    const huge = { x: 0, y: 0, w: 127_000, h: 3_000 };
    const c = make({ padding: 0, bounds: huge });
    expect(c.get().zoom).toBeCloseTo(400 / 127_000, 12);
    expect(drawn(c.get(), 127_000, 0)[0]).toBeCloseTo(400, 6);
    c.zoomBy(0.5);
    expect(c.get().zoom).toBeCloseTo(400 / 127_000, 12);
    c.zoomBy(10);
    expect(c.get().zoom).toBeCloseTo(4_000 / 127_000, 12);
    c.fit();
    expect(c.get().zoom).toBeCloseTo(400 / 127_000, 12);
  });

  it('glides to new bounds when asked, and follows a resize on the way', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const c = make({ padding: 0, animate: true });
    c.setBounds({ x: 0, y: 0, w: 800, h: 600 }, { animate: true });
    expect(c.get().zoom).toBe(1);
    // A frame at a time: the view heads for half size...
    const zooms: number[] = [];
    for (let t = 16; t <= 160; t += 16) {
      const batch = [...frames.values()];
      frames.clear();
      for (const fn of batch) fn(t);
      zooms.push(c.get().zoom);
    }
    expect(zooms.every((z, i) => z < (zooms[i - 1] ?? 1))).toBe(true);
    // ...until the element grows to hold it all, and it turns back.
    resize(800, 600);
    for (let t = 176; t <= 3000; t += 16) {
      const batch = [...frames.values()];
      frames.clear();
      for (const fn of batch) fn(t);
    }
    expect(c.get().zoom).toBe(1);
    expect(drawn(c.get(), 800, 600)).toEqual([800, 600]);
    expect(c.isFitted()).toBe(true);
  });

  it('leaves a view the reader moved where it is when the bounds change', () => {
    const c = make({ mode: 'full-page', padding: 0 });
    c.set({ x: -30, y: -20, zoom: 2 });
    c.setBounds({ x: 0, y: 0, w: 800, h: 600 }, { animate: true });
    expect(c.get()).toEqual({ x: -30, y: -20, zoom: 2 });
  });
});

describe('opening view', () => {
  const WIDE: Rect = { x: 0, y: 0, w: 2000, h: 300 };

  it('opens content too small to read at the least zoom, from the left', () => {
    size = { width: 375, height: 600 };
    const c = make({ bounds: WIDE, readableZoom: 0.8 });
    expect(c.get()).toEqual({ x: 0, y: 300 - 120, zoom: 0.8 });
    expect(c.isFitted()).toBe(true);
  });

  it('opens from the right where the page reads right to left', () => {
    size = { width: 375, height: 600 };
    // The drawing's own direction is left to right whatever the page's.
    el.style.direction = 'ltr';
    document.body.style.direction = 'rtl';
    try {
      const c = make({ bounds: WIDE, readableZoom: 0.8 });
      expect(c.get().x + 2000 * 0.8).toBeCloseTo(375, 9);
    } finally {
      document.body.style.direction = '';
    }
  });

  it('is off by default and shows the whole content', () => {
    size = { width: 375, height: 600 };
    const c = make({ bounds: WIDE });
    expect(c.get().zoom).toBeCloseTo(375 / 2000, 9);
  });

  it('keeps a fit that is already readable', () => {
    const c = make({ readableZoom: 0.5 });
    expect(c.get().zoom).toBe(1);
  });

  it('keeps the opening view through a resize, and fit shows the whole', () => {
    size = { width: 375, height: 600 };
    const c = make({ bounds: WIDE, readableZoom: 0.8 });
    resize(360, 600);
    expect(c.get().zoom).toBe(0.8);
    c.fit();
    expect(c.get().zoom).toBeCloseTo(360 / 2000, 9);
    c.fit({ opening: true });
    expect(c.get().zoom).toBe(0.8);
    key('0');
    expect(c.get().zoom).toBeCloseTo(360 / 2000, 9);
  });

  it('lets the reader scroll the part not in view', () => {
    size = { width: 375, height: 600 };
    const c = make({ bounds: WIDE, readableZoom: 0.8 });
    const e = wheel({ deltaX: 60, deltaY: 0 });
    expect(e.defaultPrevented).toBe(true);
    expect(c.get().x).toBeLessThan(0);
  });

  it('takes a new least zoom in place', () => {
    size = { width: 375, height: 600 };
    const c = make({ bounds: WIDE, readableZoom: 0.8 });
    c.setOptions({ readableZoom: 0.6 });
    expect(c.get().zoom).toBe(0.6);
    c.setOptions({ readableZoom: 0 });
    expect(c.get().zoom).toBeCloseTo(375 / 2000, 9);
  });
});

describe('subscribe', () => {
  it('notifies at most once per frame with the latest viewport', () => {
    const c = make({ mode: 'full-page' });
    const seen: Viewport[] = [];
    c.subscribe(v => seen.push(v));
    c.panBy(10, 0);
    c.panBy(10, 0);
    c.panBy(10, 0);
    expect(seen).toHaveLength(0);
    runFrames();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe(c.get());
  });

  it('stops notifying after unsubscribing', () => {
    const c = make();
    const fn = vi.fn();
    const off = c.subscribe(fn);
    off();
    c.zoomBy(2);
    runFrames();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('coordinates', () => {
  it('converts between client and content points both ways', () => {
    const c = make({ mode: 'full-page' });
    c.set({ x: 30, y: 40, zoom: 2 });
    const p = c.toCanvas(LEFT + 130, TOP + 240);
    expect(p).toEqual({ x: 50, y: 100 });
    expect(c.toClient(p.x, p.y)).toEqual({ x: LEFT + 130, y: TOP + 240 });
  });

  it('gives the part of the content in view', () => {
    const c = make({ mode: 'full-page' });
    c.set({ x: 30, y: 40, zoom: 2 });
    expect(c.visibleRect()).toEqual({
      x: -15,
      y: -20,
      w: size.width / 2,
      h: size.height / 2,
    });
  });
});

describe('wheel in full-page mode', () => {
  it('pans on a two-finger swipe and stops the page scrolling', () => {
    const c = make({ mode: 'full-page' });
    const before = c.get();
    const e = wheel({ deltaX: 15, deltaY: 30 });
    expect(e.defaultPrevented).toBe(true);
    expect(c.get().x).toBeCloseTo(before.x - 15, 9);
    expect(c.get().y).toBeCloseTo(before.y - 30, 9);
  });

  it('converts line deltas to pixels', () => {
    const c = make({ mode: 'full-page' });
    const before = c.get();
    wheel({ deltaY: 3, deltaMode: 1 });
    expect(c.get().y).toBeCloseTo(before.y - 48, 9);
  });

  it('zooms about the pointer on ctrl+wheel', () => {
    const c = make({ mode: 'full-page' });
    const at = c.toCanvas(LEFT + 50, TOP + 60);
    const e = wheel({
      deltaY: -20,
      ctrlKey: true,
      clientX: LEFT + 50,
      clientY: TOP + 60,
    });
    expect(e.defaultPrevented).toBe(true);
    expect(c.get().zoom).toBeGreaterThan(1);
    const after = c.toCanvas(LEFT + 50, TOP + 60);
    expect(after.x).toBeCloseTo(at.x, 9);
    expect(after.y).toBeCloseTo(at.y, 9);
  });

  it('zooms on cmd+wheel too', () => {
    const c = make({ mode: 'full-page' });
    wheel({ deltaY: 20, metaKey: true });
    expect(c.get().zoom).toBeLessThan(1);
  });
});

describe('wheel in embedded mode', () => {
  it('leaves the event to the page while the diagram fits', () => {
    const c = make();
    const before = c.get();
    const e = wheel({ deltaY: 40 });
    expect(e.defaultPrevented).toBe(false);
    expect(c.get()).toEqual(before);
  });

  it('always takes a zoom gesture', () => {
    const c = make();
    const e = wheel({ deltaY: -20, ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    expect(c.get().zoom).toBeGreaterThan(1);
  });

  it('scrolls a zoomed diagram and lets the page have the edge', () => {
    const c = make({ padding: 0 });
    c.zoomTo(2);
    // Scroll to the top edge.
    c.panBy(0, 10_000);
    const top = c.get();
    // Upwards at the top edge: the page's.
    const up = wheel({ deltaY: -40 });
    expect(up.defaultPrevented).toBe(false);
    expect(c.get()).toEqual(top);
    // A new gesture downwards: the diagram's.
    now += 1000;
    const down = wheel({ deltaY: 40 });
    expect(down.defaultPrevented).toBe(true);
    expect(c.get().y).toBeCloseTo(top.y - 40, 9);
  });

  it('keeps a gesture it took even at the edge', () => {
    const c = make({ padding: 0 });
    c.zoomTo(2);
    c.panBy(0, -10_000);
    c.panBy(0, 60);
    // Two events of one fling: the first scrolls to the bottom edge, the
    // second must not leak into the page.
    expect(wheel({ deltaY: 50 }).defaultPrevented).toBe(true);
    now += 16;
    expect(wheel({ deltaY: 50 }).defaultPrevented).toBe(true);
    // After a pause, a new downward gesture belongs to the page.
    now += 1000;
    expect(wheel({ deltaY: 50 }).defaultPrevented).toBe(false);
  });

  it('leaves the wheel to the page while a fitted view follows a diagram that grows', () => {
    const c = make({ animate: true });
    c.setBounds({ x: 0, y: 0, w: 1600, h: 1200 }, { animate: true });
    expect(c.isFitted()).toBe(true);
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(false);
  });

  it('does not grab a page scroll that carries it under the pointer', () => {
    const c = make({ padding: 0 });
    c.zoomTo(2);
    const before = c.get();
    // The page was scrolling under a wheel outside the diagram.
    document.body.dispatchEvent(
      new WheelEvent('wheel', { bubbles: true, deltaY: 40 })
    );
    now += 16;
    const e = wheel({ deltaY: 40 });
    expect(e.defaultPrevented).toBe(false);
    expect(c.get()).toEqual(before);
  });

  it('decides by the main axis of the swipe', () => {
    // Wide content: it can scroll sideways but not up and down.
    const c = make({
      padding: 0,
      bounds: { x: 0, y: 0, w: 2000, h: 100 },
      fitMaxZoom: 1,
      initial: { x: 0, y: 50, zoom: 1 },
    });
    expect(wheel({ deltaX: 2, deltaY: 40 }).defaultPrevented).toBe(false);
    now += 1000;
    expect(wheel({ deltaX: 40, deltaY: 2 }).defaultPrevented).toBe(true);
    expect(c.get().x).toBeCloseTo(-40, 9);
    // The axis that fits stays where it was.
    expect(c.get().y).toBe(50);
  });

  it('does not drag a fitted diagram', () => {
    const c = make();
    const before = c.get();
    pointer('pointerdown', 100, 100, { pointerType: 'touch' });
    pointer('pointermove', 100, 160, { pointerType: 'touch' });
    expect(c.get()).toEqual(before);
  });
});

describe('press to pan', () => {
  it('leaves the wheel to the page until the element is pressed', () => {
    const c = make({ mode: 'full-page', pressToPan: true });
    const before = c.get();
    expect(el.hasAttribute('data-drawsmith-press-to-pan')).toBe(true);
    expect(el.hasAttribute('data-drawsmith-engaged')).toBe(false);
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(false);
    expect(c.get()).toEqual(before);
    pointer('pointerdown', 100, 100);
    pointer('pointerup', 100, 100);
    expect(el.hasAttribute('data-drawsmith-engaged')).toBe(true);
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(true);
    expect(c.get().y).toBeCloseTo(before.y - 40, 9);
  });

  it('always zooms on ctrl+wheel', () => {
    const c = make({ mode: 'full-page', pressToPan: true });
    expect(wheel({ deltaY: -20, ctrlKey: true }).defaultPrevented).toBe(true);
    expect(c.get().zoom).toBeGreaterThan(1);
  });

  it('gives the page its scroll back on Escape and on a press outside', () => {
    make({ mode: 'full-page', pressToPan: true });
    pointer('pointerdown', 100, 100);
    key('Escape');
    expect(el.hasAttribute('data-drawsmith-engaged')).toBe(false);
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(false);
    pointer('pointerdown', 100, 100);
    pointer('pointerup', 100, 100);
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(true);
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    pointer('pointerdown', 500, 500, {}, outside);
    outside.remove();
    expect(el.hasAttribute('data-drawsmith-engaged')).toBe(false);
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(false);
  });

  it('lets a finger swipe the page and engages on a tap', () => {
    const c = make({ mode: 'full-page', pressToPan: true });
    const before = c.get();
    expect(el.style.touchAction).toBe('pan-x pan-y');
    const touch = { pointerType: 'touch' };
    pointer('pointerdown', 100, 100, touch);
    pointer('pointermove', 100, 160, touch);
    pointer('pointercancel', 100, 160, touch);
    expect(c.get()).toEqual(before);
    expect(el.hasAttribute('data-drawsmith-engaged')).toBe(false);
    pointer('pointerdown', 100, 100, touch);
    pointer('pointerup', 101, 100, touch);
    expect(el.hasAttribute('data-drawsmith-engaged')).toBe(true);
    expect(el.style.touchAction).toBe('none');
  });

  it('is off by default and leaves nothing behind', () => {
    const c = make({ mode: 'full-page' });
    expect(el.hasAttribute('data-drawsmith-press-to-pan')).toBe(false);
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(true);
    c.destroy();
    const d = make({ mode: 'full-page', pressToPan: true });
    pointer('pointerdown', 100, 100);
    d.destroy();
    expect(el.hasAttribute('data-drawsmith-press-to-pan')).toBe(false);
    expect(el.hasAttribute('data-drawsmith-engaged')).toBe(false);
  });
});

describe('Safari gestures', () => {
  it('zooms about the gesture point', () => {
    const c = make({ mode: 'full-page' });
    const at = c.toCanvas(LEFT + 80, TOP + 90);
    const fire = (type: string, scale: number): Event => {
      const e = new Event(type, { cancelable: true });
      Object.assign(e, { scale, clientX: LEFT + 80, clientY: TOP + 90 });
      el.dispatchEvent(e);
      return e;
    };
    expect(fire('gesturestart', 1).defaultPrevented).toBe(true);
    fire('gesturechange', 2);
    expect(c.get().zoom).toBeCloseTo(2, 9);
    // Ctrl+wheel during the gesture is ignored, not counted twice.
    wheel({ deltaY: -20, ctrlKey: true });
    expect(c.get().zoom).toBeCloseTo(2, 9);
    fire('gestureend', 2);
    const after = c.toCanvas(LEFT + 80, TOP + 90);
    expect(after.x).toBeCloseTo(at.x, 9);
    expect(after.y).toBeCloseTo(at.y, 9);
  });
});

describe('drag', () => {
  it('does not pan or capture before the threshold, and keeps the click', () => {
    const c = make({ mode: 'full-page' });
    const before = c.get();
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 102, 101);
    pointer('pointerup', 102, 101);
    expect(c.get()).toEqual(before);
    expect(el.setPointerCapture).not.toHaveBeenCalled();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    const onClick = vi.fn();
    el.addEventListener('click', onClick);
    el.dispatchEvent(click);
    expect(onClick).toHaveBeenCalled();
  });

  it('pans past the threshold and swallows the click that ends it', () => {
    vi.useFakeTimers();
    try {
      const c = make({ mode: 'full-page' });
      const before = c.get();
      pointer('pointerdown', 100, 100);
      pointer('pointermove', 110, 100);
      pointer('pointermove', 130, 120);
      expect(el.setPointerCapture).toHaveBeenCalledWith(1);
      expect(c.get().x).toBeCloseTo(before.x + 30, 9);
      expect(c.get().y).toBeCloseTo(before.y + 20, 9);
      pointer('pointerup', 130, 120);
      const onClick = vi.fn();
      el.addEventListener('click', onClick);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(onClick).not.toHaveBeenCalled();
      // The guard is gone by the next task.
      vi.runAllTimers();
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(onClick).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('follows a press that leaves the element before it pans', () => {
    const c = make({ mode: 'full-page' });
    const before = c.get();
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 250, 100, {}, document.body);
    expect(c.get().x).toBeCloseTo(before.x + 150, 9);
  });

  it('ignores the right button and presses the host filters out', () => {
    const c = make({
      mode: 'full-page',
      canDrag: e => !(e.target as Element).hasAttribute('data-node'),
    });
    const before = c.get();
    pointer('pointerdown', 100, 100, { button: 2 });
    pointer('pointermove', 150, 100);
    expect(c.get()).toEqual(before);
    pointer('pointerup', 150, 100);
    const node = document.createElement('span');
    node.setAttribute('data-node', '');
    el.appendChild(node);
    pointer('pointerdown', 100, 100, {}, node);
    pointer('pointermove', 150, 100);
    expect(c.get()).toEqual(before);
  });
});

describe('touch', () => {
  it('pinches about the midpoint of two fingers', () => {
    const c = make({ mode: 'full-page' });
    const mid = c.toCanvas(LEFT + 200, TOP + 150);
    const t = { pointerType: 'touch' };
    pointer('pointerdown', 150, 150, { ...t, pointerId: 1 });
    pointer('pointerdown', 250, 150, { ...t, pointerId: 2 });
    pointer('pointermove', 100, 150, { ...t, pointerId: 1 });
    pointer('pointermove', 300, 150, { ...t, pointerId: 2 });
    expect(c.get().zoom).toBeCloseTo(2, 9);
    const after = c.toCanvas(LEFT + 200, TOP + 150);
    expect(after.x).toBeCloseTo(mid.x, 9);
    expect(after.y).toBeCloseTo(mid.y, 9);
  });

  it('sets touch-action for the state', () => {
    const c = make();
    expect(el.style.touchAction).toBe('pan-x pan-y');
    c.zoomTo(3);
    runFrames();
    expect(el.style.touchAction).toBe('none');
  });

  it('drops a pointer the browser cancels', () => {
    const c = make({ mode: 'full-page' });
    const t = { pointerType: 'touch' };
    pointer('pointerdown', 100, 100, t);
    pointer('pointercancel', 100, 100, t);
    const before = c.get();
    pointer('pointermove', 200, 200, t);
    expect(c.get()).toEqual(before);
  });
});

describe('keyboard', () => {
  it('makes the element focusable', () => {
    make();
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it('pans with arrows and zooms with + and -', () => {
    const c = make({ mode: 'full-page' });
    const before = c.get();
    expect(key('ArrowRight').defaultPrevented).toBe(true);
    expect(c.get().x).toBeCloseTo(before.x - 40, 9);
    key('ArrowDown');
    expect(c.get().y).toBeCloseTo(before.y - 40, 9);
    key('+');
    expect(c.get().zoom).toBeCloseTo(1.25, 9);
    key('-');
    key('-');
    expect(c.get().zoom).toBeCloseTo(0.8, 9);
  });

  it('fits with 0 and shows 100 % with 1', () => {
    const c = make({ mode: 'full-page', padding: 0 });
    c.set({ x: 5, y: 5, zoom: 3 });
    key('1');
    expect(c.get().zoom).toBe(1);
    c.set({ x: 5, y: 5, zoom: 3 });
    key('0');
    expect(c.isFitted()).toBe(true);
    expect(c.get().zoom).toBe(1);
  });

  it('leaves arrows to the page when an embedded diagram cannot move', () => {
    make();
    expect(key('ArrowDown').defaultPrevented).toBe(false);
  });

  it('leaves browser shortcuts alone', () => {
    const c = make();
    expect(key('+', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(c.get().zoom).toBe(1);
  });
});

describe('animation', () => {
  it('animates fit and lands exactly on the target', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const c = make({ mode: 'full-page', padding: 0, animate: true });
    c.set({ x: 0, y: 0, zoom: 3 });
    const t0 = performance.now();
    c.fit({ animate: true });
    expect(c.get().zoom).toBe(3);
    runFrames(t0 + 1000);
    expect(c.get().zoom).toBe(1);
    expect(c.isFitted()).toBe(true);
  });

  it('jumps when the user prefers reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const c = make({ mode: 'full-page', padding: 0, animate: true });
    c.set({ x: 0, y: 0, zoom: 3 });
    c.fit({ animate: true });
    expect(c.get().zoom).toBe(1);
  });
});

describe('destroy', () => {
  it('removes every listener and observer and restores the element', () => {
    el.style.touchAction = 'auto';
    const c = make({ mode: 'full-page' });
    const fn = vi.fn();
    c.subscribe(fn);
    const before = c.get();
    c.destroy();
    vp = null;
    expect(wheel({ deltaY: 40 }).defaultPrevented).toBe(false);
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 200, 200);
    key('+');
    resize(800, 600);
    runFrames();
    expect(c.get()).toEqual(before);
    expect(fn).not.toHaveBeenCalled();
    expect(el.style.touchAction).toBe('auto');
    expect(el.hasAttribute('tabindex')).toBe(false);
    expect(observers.every(o => o.targets.size === 0)).toBe(true);
  });
});
