// What a finger needs that a mouse does not: a larger slop before a press
// becomes a drag, a long press in place of the right button, and handles
// that can be hit by something much less precise than a cursor.

import type { Id, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { cosSin } from '@drawsmith/core/svg';
import type { ViewportController } from '@drawsmith/dom';
import type {
  PointerInput,
  PressInput,
  SessionGesture,
  Target,
} from './gestures';
import type { Overlay } from './overlay';
import type { Reports } from './reports';
import {
  pastThreshold,
  pressClick,
  pressDown,
  type SelectionChange,
} from './selection';

/** The kind of pointer last used on a canvas. A pen hovers and aims as a
 *  mouse does; a finger does neither. */
export type PointerKind = 'mouse' | 'pen' | 'touch';

/** How far a finger moves before a press becomes a drag, in screen
 *  pixels: a finger rolls a little as it lands and lifts. */
export const TOUCH_SLOP = 10;

/** How long a finger rests without moving past `TOUCH_SLOP` before it is
 *  a long press, in milliseconds. */
export const LONG_PRESS_MS = 500;

/** The least side of a handle's hit area for a finger, in screen
 *  pixels. */
export const TOUCH_HIT = 44;

/** Two taps closer than this in time, in milliseconds, and in space, in
 *  screen pixels, are a double tap. */
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_SLOP = 24;

/** How far the hit area of a resize handle reaches into its box for a
 *  finger, in screen pixels: as far as for a mouse, so the middle of a
 *  small node still drags it, while the rest of the area lies outside. */
const HANDLE_INSIDE = 8;

/**
 * The handle a finger at `at` (canvas units) lands on, among every handle
 * the overlay shows: each has a hit area `TOUCH_HIT` pixels square, centred
 * on it except for a resize handle's, which reaches outward from its box.
 * Where areas overlap the nearest handle wins. `resolve` gives the target
 * a press at a handle's middle has, or null to pass it over.
 */
export function touchHandleAt(
  overlay: Overlay,
  at: Point,
  zoom: number,
  resolve: (p: Point) => Target | null
): Target | null {
  const half = TOUCH_HIT / 2 / zoom;
  const out = half - HANDLE_INSIDE / zoom;
  let best: Target | null = null;
  let far = Number.POSITIVE_INFINITY;
  const consider = (x: number, y: number, ox = 0, oy = 0, angle = 0): void => {
    // A turned handle's area is turned with it: the finger is read in
    // the handle's own frame.
    let px = at.x - x;
    let py = at.y - y;
    if (angle !== 0) {
      const [c, s] = cosSin(angle);
      [px, py] = [c * px + s * py, -s * px + c * py];
    }
    if (Math.abs(px - ox * out) > half || Math.abs(py - oy * out) > half)
      return;
    const d = (at.x - x) ** 2 + (at.y - y) ** 2;
    if (d >= far) return;
    const t = resolve({ x, y });
    if (!t) return;
    best = t;
    far = d;
  };
  for (const h of overlay.handles)
    consider(
      h.x,
      h.y,
      h.handle.includes('e') ? 1 : h.handle.includes('w') ? -1 : 0,
      h.handle.includes('s') ? 1 : h.handle.includes('n') ? -1 : 0,
      h.angle
    );
  for (const m of overlay.connect?.ports ?? []) consider(m.x, m.y);
  for (const m of overlay.connect?.ends ?? []) consider(m.x, m.y);
  for (const m of overlay.bends) consider(m.x, m.y);
  if (overlay.rotate) consider(overlay.rotate.x, overlay.rotate.y);
  return best;
}

/** How long the ring of a long press stays, in milliseconds. */
const HOLD_RING_MS = 600;
/** A `dblclick` or `contextmenu` this soon after a finger lifted is the
 *  browser's own reading of that touch, which the session has read
 *  already, in milliseconds. */
const TOUCH_ECHO_MS = 800;

/** A press as the fingers see it: the session's own press record. */
export interface FingerPress {
  gesture: SessionGesture;
  readonly pointerId: number;
  readonly start: Point;
  moved: boolean;
  dead: boolean;
  /** A finger, with how the press went down and the selection before it,
   *  for a long press and for a pinch that takes the press over. */
  readonly touch?: {
    readonly down: PressInput;
    readonly selection: readonly Id[];
    readonly entered: Id | null;
  };
}

/** What reading fingers needs from the session. */
export interface FingersDeps {
  readonly store: DiagramStore;
  readonly viewport: ViewportController;
  readonly win: Window;
  readonly reports: Reports;
  /** The gesture a long press on empty canvas hands the press to. */
  readonly marquee: SessionGesture;
  now(): number;
  destroyed(): boolean;
  tool(): string;
  pointerType(): PointerKind;
  /** The press running, if any. */
  press(): FingerPress | null;
  /** Ends the press running without letting its gesture know. */
  dropPress(): void;
  targetAt(at: Point): Target;
  selectionChange(change: SelectionChange): void;
  /** A double click or tap at `input`, as the session reads one. */
  doubleAt(input: PressInput, source: 'touch'): boolean;
  refreshCursor(): void;
  /** Works the overlay out again; true when it changed. */
  refreshOverlay(): boolean;
  notify(): void;
}

/** The session's reading of fingers (see the session's comment). */
export interface Fingers {
  /** One finger on what no gesture takes pans the view; this draws the
   *  ring of a long press and says the last pointer was a finger. */
  readonly gesture: SessionGesture;
  /** A finger going down; true when it is not the first, which goes on
   *  as a press. */
  down(e: PointerEvent): boolean;
  /** A press by a finger began: it may become a long press. */
  pressed(press: FingerPress): void;
  /** A press by a finger moved or ended: it is no long press. */
  clearHold(): void;
  /** A press by a finger lifted. */
  lifted(press: FingerPress, input: PointerInput): void;
  /** Whether a `dblclick` or `contextmenu` now is the browser's echo of a
   *  touch, or fingers are down. */
  echo(): boolean;
  /** Whether a mouse event now comes just after a finger lifted. */
  justLifted(): boolean;
  destroy(): void;
}

/** Starts reading fingers for one session. */
export function createFingers(deps: FingersDeps): Fingers {
  const { store, viewport, win, reports, marquee, now } = deps;
  /** Fingers down on the canvas, by pointer id, in client pixels. */
  const touches = new Map<number, Point>();
  let touchAbort: AbortController | null = null;
  /** Two or more fingers went down: the view has them until all lift. */
  let pinching = false;
  let lastTouchUp = Number.NEGATIVE_INFINITY;
  let lastTap: { at: Point; time: number } | null = null;
  let holdTimer = 0;
  let holdRing: Point | null = null;
  let holdRingTimer = 0;
  /** Where a pan by one finger last was, in client pixels. */
  let panLast: Point = { x: 0, y: 0 };

  /** One finger on what no gesture takes pans the view; this draws the
   *  ring of a long press and says the last pointer was a finger. */
  const gesture: SessionGesture = {
    move(input) {
      viewport.panBy(input.client.x - panLast.x, input.client.y - panLast.y);
      panLast = input.client;
    },
    end(input, moved) {
      if (moved) return;
      // A tap on a frame's body selects the frame, as a click does.
      const t = deps.targetAt(input.at);
      const frame = t.kind === 'empty' ? t.frame : undefined;
      if (frame === undefined) {
        deps.selectionChange({ type: 'clear' });
        return;
      }
      const st = store.getState();
      const down = pressDown(st.doc, st.selection, st.entered, frame, false);
      deps.selectionChange(down.change);
      if (down.press.on === 'element')
        deps.selectionChange(pressClick(down.press, frame));
    },
    overlay: () =>
      deps.pointerType() === 'touch' || holdRing
        ? { touch: deps.pointerType() === 'touch', hold: holdRing }
        : null,
  };

  /** A finger going down; true when it is not the first, which goes on
   *  as a press. A second finger hands every finger to the view, which
   *  pinches with them, and takes back what the first had begun, as
   *  Escape does: fingers rarely land together, so the first finger's
   *  drag is most often the start of the pinch rather than a move. */
  function touchDown(e: PointerEvent): boolean {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 1) {
      touchAbort = new AbortController();
      const signal = touchAbort.signal;
      win.addEventListener(
        'pointermove',
        m => {
          if (touches.has(m.pointerId))
            touches.set(m.pointerId, { x: m.clientX, y: m.clientY });
        },
        { signal, passive: true }
      );
      win.addEventListener('pointerup', touchUp, { signal });
      win.addEventListener('pointercancel', touchUp, { signal });
      return false;
    }
    if (pinching) return true;
    pinching = true;
    lastTap = null;
    const pr = deps.press();
    if (pr && pr.pointerId !== e.pointerId) {
      deps.dropPress();
      clearHold();
      pr.dead = true;
      pr.gesture.cancel?.();
      // The selection a press made as it went down goes back too.
      if (pr.touch)
        store.select(pr.touch.selection, { entered: pr.touch.entered });
      deps.refreshCursor();
      if (deps.refreshOverlay()) deps.notify();
    }
    for (const [id, p] of touches)
      if (id !== e.pointerId) viewport.adoptPointer(id, p.x, p.y);
    return true;
  }

  function touchUp(e: PointerEvent): void {
    if (!touches.delete(e.pointerId)) return;
    lastTouchUp = now();
    if (touches.size > 0) return;
    pinching = false;
    touchAbort?.abort();
    touchAbort = null;
  }

  function clearHold(): void {
    if (holdTimer) win.clearTimeout(holdTimer);
    holdTimer = 0;
  }

  /** A finger rested without moving: on empty canvas the selection
   *  rectangle starts, on anything else the context menu is asked for. */
  function onHold(): void {
    holdTimer = 0;
    const pr = deps.press();
    if (!pr?.touch || pr.moved || pr.dead || deps.destroyed()) return;
    const input = pr.touch.down;
    if (pr.gesture === gesture) {
      if (!marquee.press?.({ ...input, target: { kind: 'empty' } })) return;
      pr.gesture = marquee;
      pr.moved = true;
    } else {
      // A finger resting on a connection point is still a tap there. One
      // resting on the body of a selected frame asks for the frame's menu.
      if (
        (input.target.kind === 'empty' && input.target.frame === undefined) ||
        input.target.kind === 'port' ||
        !reports.wantsMenus()
      )
        return;
      pr.dead = true;
      pr.gesture.cancel?.();
      reports.openMenu(input, 'touch');
    }
    lastTap = null;
    showHold(input.at);
    deps.refreshCursor();
  }

  function showHold(at: Point): void {
    holdRing = at;
    if (holdRingTimer) win.clearTimeout(holdRingTimer);
    holdRingTimer = win.setTimeout(() => {
      holdRingTimer = 0;
      holdRing = null;
      if (deps.refreshOverlay()) deps.notify();
    }, HOLD_RING_MS);
    if (deps.refreshOverlay()) deps.notify();
  }

  /** A finger lifted: a second tap close to the first, in time and on
   *  screen, is a double tap. */
  function tapped(pr: FingerPress, input: PointerInput): void {
    if (pr.dead || pr.moved || pinching) {
      lastTap = null;
      return;
    }
    const t = now();
    const was = lastTap;
    lastTap = { at: input.client, time: t };
    if (
      !was ||
      t - was.time > DOUBLE_TAP_MS ||
      pastThreshold(was.at, input.client, DOUBLE_TAP_SLOP)
    )
      return;
    lastTap = null;
    deps.doubleAt(
      { ...input, target: deps.targetAt(input.at), tool: deps.tool() },
      'touch'
    );
  }

  return {
    gesture,
    down: touchDown,
    pressed(press) {
      panLast = press.start;
      if (deps.tool() === 'select')
        holdTimer = win.setTimeout(onHold, LONG_PRESS_MS);
    },
    clearHold,
    lifted: tapped,
    echo: () => touches.size > 0 || now() - lastTouchUp < TOUCH_ECHO_MS,
    justLifted: () => now() - lastTouchUp < TOUCH_ECHO_MS,
    destroy() {
      clearHold();
      if (holdRingTimer) win.clearTimeout(holdRingTimer);
      touchAbort?.abort();
      touches.clear();
    },
  };
}
