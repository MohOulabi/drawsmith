// Extensions: code a host adds to a session that needs nothing of its
// insides, such as a clipboard. Each is given the element and the store
// and returns what undoes whatever it attached.

import type { Geometry, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { EditorAction } from './keymap';

/** What a session offers an extension. */
export interface ExtensionContext {
  /** A point on screen, in client pixels, in canvas units. */
  toCanvas(clientX: number, clientY: number): Point;
  /** Does what a key would; true when it did something. */
  perform(action: EditorAction): boolean;
  /** Where everything is drawn now, or null before the first picture. */
  geometry(): Geometry | null;
}

/** Attaches something to a session; returns what takes it off again. */
export type EditorExtension = (
  element: SVGSVGElement,
  store: DiagramStore,
  ctx: ExtensionContext
) => () => void;
