// Extensions: code a host adds to a session that needs nothing of its
// insides, such as a clipboard, or an answer to what the session reports
// (`connectedCopy` answers a click on a connection point). Each is given
// the element and the store and returns what undoes whatever it attached.
// The engine's own extensions use this context and nothing more, so a
// host's can do all they do.

import type { Geometry, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { PortClickOptions, PortClickRequest } from './connected';
import type { EditorAction } from './keymap';

/** What a session offers an extension. */
export interface ExtensionContext {
  /** A point on screen, in client pixels, in canvas units. */
  toCanvas(clientX: number, clientY: number): Point;
  /** Does what a key would; true when it did something. */
  perform(action: EditorAction): boolean;
  /** Where everything is drawn now, or null before the first picture. */
  geometry(): Geometry | null;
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
