/* Test support: a session on an svg in happy-dom, which lays nothing out,
   so the canvas is given a size by hand and animation frames are run by
   the tests. Nothing in the package entry imports this. */

import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import {
  createEditor,
  type EditorOptions,
  type EditorSession,
} from './session';

/** What a test file gets from `setUpSessions`. */
export interface Sessions {
  /** Runs the animation frames asked for, and those they ask for. */
  runFrames(): void;
  /** A session on a store holding `doc`, once its first picture is
   *  drawn. */
  open(
    doc: DiagramDoc,
    options?: Partial<EditorOptions>
  ): Promise<{ store: DiagramStore; editor: EditorSession }>;
  svg(): SVGSVGElement;
  /** A pointer event at a point on screen, in client pixels. */
  dispatch(
    target: EventTarget,
    type: string,
    at: Point,
    init?: PointerEventInit
  ): void;
  /** A pointer event at a canvas point. */
  pointer(
    editor: EditorSession,
    target: EventTarget,
    type: string,
    at: Point,
    init?: PointerEventInit
  ): void;
  /** A press at `from` in canvas units moved in `steps` frames to `to`
   *  and let go, with Ctrl held for `mod` and the fields of `init` on
   *  every event; held unless `release` is false. */
  drag(
    editor: EditorSession,
    from: Point,
    to: Point,
    options?: {
      steps?: number;
      mod?: boolean;
      init?: PointerEventInit;
      release?: boolean;
    }
  ): void;
  /** A key pressed on the canvas, or let go when `down` is false. */
  key(k: string, init?: KeyboardEventInit, down?: boolean): void;
}

/** Sets up a fresh canvas and frame queue for each test of the file. */
export function setUpSessions(): Sessions {
  let frames = new Map<number, FrameRequestCallback>();
  let next = 1;
  let svg: SVGSVGElement;
  let editors: EditorSession[] = [];

  beforeEach(() => {
    frames = new Map();
    next = 1;
    editors = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => {
      const id = next++;
      frames.set(id, fn);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
      frames.delete(id);
    });
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(svg);
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, x: 0, y: 0, width: 1000, height: 800 }) as DOMRect;
    Object.defineProperty(svg, 'clientWidth', { value: 1000 });
    Object.defineProperty(svg, 'clientHeight', { value: 800 });
    Object.defineProperty(svg, 'clientLeft', { value: 0 });
    Object.defineProperty(svg, 'clientTop', { value: 0 });
  });

  afterEach(() => {
    for (const e of editors) e.destroy();
    svg.remove();
    vi.restoreAllMocks();
  });

  function runFrames(): void {
    for (let i = 0; i < 100 && frames.size > 0; i++) {
      const batch = [...frames.values()];
      frames.clear();
      for (const fn of batch) fn(performance.now());
    }
  }

  function dispatch(
    target: EventTarget,
    type: string,
    at: Point,
    init: PointerEventInit = {}
  ): void {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: at.x,
        clientY: at.y,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        ...init,
      })
    );
  }

  function pointer(
    editor: EditorSession,
    target: EventTarget,
    type: string,
    at: Point,
    init: PointerEventInit = {}
  ): void {
    dispatch(target, type, editor.viewport.toClient(at.x, at.y), init);
  }

  return {
    runFrames,
    svg: () => svg,
    async open(doc, options = {}) {
      const store = createDiagramStore({ doc });
      const editor = createEditor(svg, { store, worker: false, ...options });
      editors.push(editor);
      await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
      runFrames();
      return { store, editor };
    },
    dispatch,
    pointer,
    drag(
      editor,
      from,
      to,
      { steps = 5, mod = false, init = {}, release = true } = {}
    ) {
      const fields = { ctrlKey: mod, ...init };
      pointer(editor, svg, 'pointerdown', from, fields);
      for (let i = 1; i <= steps; i++) {
        const p = {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        };
        pointer(editor, window, 'pointermove', p, fields);
        runFrames();
      }
      if (!release) return;
      pointer(editor, window, 'pointerup', to, fields);
      runFrames();
    },
    key(k, init = {}, down = true) {
      svg.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', {
          key: k,
          bubbles: true,
          cancelable: true,
          ...init,
        })
      );
    },
  };
}
