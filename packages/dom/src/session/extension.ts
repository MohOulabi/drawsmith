// Extensions: code a host adds to a session that needs nothing of its
// insides, such as a clipboard, or an answer to what the session reports
// (`connectedCopy` answers a click on a connection point). Each is given
// the element and the store and returns what undoes whatever it attached.
// The engine's own extensions (`connectedCopy`, and the clipboard, which
// the session attaches itself unless told not to) are given this context
// and nothing more, so a host's can do all they do. The rest of the
// editor is not built this way: gestures, handles and the overlay are the
// session's own and have no door here.

import type { Geometry, Point, Rect } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { LayoutContext } from '../clipboard';
import type { PortClickOptions, PortClickRequest } from './connected';
import type { EditorAction } from './keymap';

/** What a session offers an extension. */
export interface ExtensionContext {
  /** A point on screen, in client pixels, in canvas units. */
  toCanvas(clientX: number, clientY: number): Point;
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
}

/** Attaches something to a session; returns what takes it off again. */
export type EditorExtension = (
  element: SVGSVGElement,
  store: DiagramStore,
  ctx: ExtensionContext
) => () => void;
