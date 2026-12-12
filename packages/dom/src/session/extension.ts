// Extensions: code a host adds to a session that needs nothing of its
// insides, such as a clipboard, an answer to what the session reports
// (`connectedCopy` answers a click on a connection point), or a step that
// follows what a picture shows (`makeRoom` moves shapes down below a node
// that grew). Each is given
// the element and the store and returns what undoes whatever it attached.
// The engine's own extensions (`connectedCopy`, `makeRoom`, and the clipboard, which
// the session attaches itself unless told not to) are given this context
// and nothing more, so a host's can do all they do. The rest of the
// editor is not built this way: gestures, handles and the overlay are the
// session's own and have no door here.

import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import type { DiagramStore, PolicyLayer } from '@drawsmith/core/edit';
import type { LayoutContext } from '../clipboard';
import type { Viewport } from '../viewport';
import type { PortClickOptions, PortClickRequest } from './connected';
import type { EditorAction } from './keymap';

/** A picture the session shows: the document it was drawn from and where
 *  everything is drawn in it. The session moves boxes in the geometry it
 *  shows in place, so keep a copy of what must outlast the call. */
export interface ShownPicture {
  /** The document the picture shows. */
  readonly doc: DiagramDoc;
  /** Where everything is drawn in it. */
  readonly geometry: Geometry;
}

/** What a session offers an extension. */
export interface ExtensionContext {
  /** A point on screen, in client pixels, in canvas units. */
  toCanvas(clientX: number, clientY: number): Point;
  /** A point in canvas units, in client pixels: where to put something
   *  of the page's own, such as a button, over a part of the drawing. */
  toClient(x: number, y: number): Point;
  /** The part of the canvas in view, in canvas units. */
  visibleRect(): Rect;
  /** Does what a key would; true when it did something. */
  perform(action: EditorAction): boolean;
  /** Where everything is drawn now, or null before the first picture. */
  geometry(): Geometry | null;
  /** What the session measures and lays out with now (its shapes,
   *  measurer, icons, theme and layout worker) and the words it says, for
   *  an extension that brings elements in and must lay them out as the
   *  session would: it is what `addBeside` and `attachClipboard` take.
   *  Ask each time and do not keep the answer, since a theme, a font set
   *  or a list given later changes it. */
  layoutContext(): LayoutContext;
  /** Calls `listener` with each click (or tap) on a node's connection
   *  point, as `EditorSession.onPortClick` does; returns what stops it. */
  onPortClick(
    listener: (request: PortClickRequest) => void,
    options?: PortClickOptions
  ): () => void;
  /** Calls `listener` with the picture shown now, when there is one, and
   *  each time it changes: a new picture drawn from the document, or one
   *  whose boxes or document moved on, as while a person drags or types.
   *  A change to the store is shown only once it is drawn, so `doc` may
   *  lag behind the store's for a moment. Returns what stops it. */
  onShown(listener: (shown: ShownPicture) => void): () => void;
  /** Calls `listener` with the view now and each time it pans or zooms,
   *  at most once a frame, so that what is placed with `toClient` can
   *  follow. Returns what stops it. */
  onView(listener: (view: Viewport) => void): () => void;
  /** Answers questions of the store's policy beside the host's (see
   *  `PolicyLayer`): `canChange` to refuse a change before it lands, and
   *  `canConnect`, `onMove`, `onResize`, `onImport` and `onExport` as the
   *  host's of the same names are asked. The host's own are never
   *  replaced, and a host's new ones never replace these: each
   *  extension's is asked in the order they were added, then the host's.
   *  Returns what takes it off; it is also taken off with the
   *  extension. */
  addPolicy(layer: PolicyLayer): () => void;
}

/** Attaches something to a session; returns what takes it off again, or
 *  nothing when there is nothing to undo. What it listened to through
 *  `ctx` is let go when it is taken off, whether or not it does so. */
export type EditorExtension = (
  element: SVGSVGElement,
  store: DiagramStore,
  ctx: ExtensionContext
  // biome-ignore lint/suspicious/noConfusingVoidType: so a function with no return statement is one
) => (() => void) | void;
