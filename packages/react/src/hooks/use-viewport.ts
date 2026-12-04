/* The view of the canvas under an `EditorRoot`, for zoom controls and a minimap
   beside it. The zoom is React state, read so a control re-renders only
   when the zoom changes, never while the canvas is panned; every frame of
   the view is a subscription outside React, for a minimap. */

import type { Id, Point, Rect } from '@drawsmith/core';
import type { Viewport } from '@drawsmith/dom';
import type { EditorSession } from '@drawsmith/dom/edit';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useSessionOf } from './use-editor';

/** How much one step of `zoomIn` or `zoomOut` zooms. */
export const ZOOM_STEP = 1.25;

/** Room left either side of a zoom limit, so rounding never keeps a
 *  button enabled that would do nothing. */
const EPSILON = 1e-6;

/** The view at one moment, for a minimap. */
export interface ViewSnapshot {
  /** Pan and zoom: a canvas point `p` is drawn at
   *  `(p.x * zoom + x, p.y * zoom + y)` in the canvas element. */
  readonly view: Viewport;
  /** The part of the canvas in view, in canvas units. */
  readonly visible: Rect;
  /** Everything drawn, in canvas units; null before the first picture. */
  readonly bounds: Rect | null;
}

/** What `useViewport` returns. */
export interface ViewportValue {
  /** Screen pixels per canvas unit: 1 is the natural size. */
  readonly zoom: number;
  readonly canZoomIn: boolean;
  readonly canZoomOut: boolean;
  zoomIn(): void;
  zoomOut(): void;
  /** Zooms about the middle of the view. */
  zoomTo(zoom: number): void;
  /** Shows the whole diagram, never larger than its natural size. */
  fit(): void;
  /** Shows the selection whole with room round it, gliding there; a
   *  small selection no larger than its natural size, and asked again
   *  while the view is still there, filling the view up to 400%
   *  (`EditorSession.fitSelection`). Does nothing when nothing is
   *  selected. */
  fitSelection(): void;
  /** Brings elements into view on the canvas when any of them is out of
   *  it, gliding as the keyboard walk does and keeping the zoom
   *  (`EditorSession.reveal`): what a find field does for the match it
   *  steps to. */
  reveal(ids: readonly Id[]): void;
  /** A client point (as on a pointer event) in canvas units. */
  toCanvas(clientX: number, clientY: number): Point;
  /** A canvas point in client pixels. */
  toClient(x: number, y: number): Point;
  /**
   * Calls `listener` whenever the view changes, at most once a frame,
   * without going through React: what a minimap uses, reading `get()` in
   * the listener and drawing the visible rectangle itself. A new canvas
   * gives the hook a new value, so subscribe in an effect that depends on
   * it.
   */
  subscribe(listener: () => void): () => void;
  /** The view now; null before a canvas is in the page. */
  get(): ViewSnapshot | null;
  /** Moves the view so the canvas point (`x`, `y`) is in its middle, at
   *  once, keeping the zoom: what a press on a minimap does. */
  panTo(x: number, y: number): void;
  /** Moves the drawing by (`dx`, `dy`) screen pixels, at once. */
  panBy(dx: number, dy: number): void;
}

const NOTHING = (): (() => void) => () => {};
const ORIGIN: Point = { x: 0, y: 0 };

function limits(editor: EditorSession | null): { min: number; max: number } {
  return editor?.zoomLimits() ?? { min: 0, max: Number.POSITIVE_INFINITY };
}

/**
 * Zoom and fit for the canvas under this `EditorRoot`, and the view for a
 * minimap. A component that shows the zoom re-renders when the zoom
 * changes, never while the canvas is panned.
 */
export function useViewport(): ViewportValue {
  const editor = useSessionOf('useViewport');
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!editor) return () => {};
      const offView = editor.viewport.subscribe(() => listener());
      // The limits move with the drawing and the element.
      const offEditor = editor.subscribe(listener);
      return () => {
        offView();
        offEditor();
      };
    },
    [editor]
  );
  const zoom = useSyncExternalStore(
    editor ? subscribe : NOTHING,
    () => editor?.viewport.get().zoom ?? 1,
    () => 1
  );
  const canZoomIn = useSyncExternalStore(
    subscribe,
    () =>
      editor !== null &&
      editor.viewport.get().zoom < limits(editor).max - EPSILON,
    () => false
  );
  const canZoomOut = useSyncExternalStore(
    subscribe,
    () =>
      editor !== null &&
      editor.viewport.get().zoom > limits(editor).min + EPSILON,
    () => false
  );
  return useMemo((): ViewportValue => {
    const vp = editor?.viewport;
    return {
      zoom,
      canZoomIn,
      canZoomOut,
      zoomIn: () => vp?.zoomBy(ZOOM_STEP, { animate: true }),
      zoomOut: () => vp?.zoomBy(1 / ZOOM_STEP, { animate: true }),
      zoomTo: z => vp?.zoomTo(z, { animate: true }),
      fit: () => vp?.fit({ animate: true }),
      fitSelection: () => {
        editor?.fitSelection();
      },
      reveal: ids => {
        editor?.reveal(ids);
      },
      toCanvas: (x, y) => vp?.toCanvas(x, y) ?? ORIGIN,
      toClient: (x, y) => vp?.toClient(x, y) ?? ORIGIN,
      subscribe: listener => (vp ? vp.subscribe(() => listener()) : () => {}),
      get: () => {
        if (!editor) return null;
        const box = editor.getScene()?.viewBox;
        return {
          view: editor.viewport.get(),
          visible: editor.viewport.visibleRect(),
          bounds: box ?? null,
        };
      },
      panTo: (x, y) => {
        if (!vp) return;
        const r = vp.visibleRect();
        const { zoom: z } = vp.get();
        vp.panBy((r.x + r.w / 2 - x) * z, (r.y + r.h / 2 - y) * z);
      },
      panBy: (dx, dy) => vp?.panBy(dx, dy),
    };
  }, [editor, zoom, canZoomIn, canZoomOut]);
}
