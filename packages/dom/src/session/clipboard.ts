// The clipboard: copy, cut and paste on the session's element. It is an
// ordinary extension that uses only what every extension is given. Unlike
// `connectedCopy` it is on unless the host says `clipboard: false`, so the
// session adds it to the host's list itself and it is not passed in
// `extensions`. A host with a clipboard of its own turns this one off and
// attaches its own the same way.

import { attachClipboard, type ClipboardResult } from '../clipboard';
import type { EditorExtension } from './extension';

/** The clipboard as an extension, telling `onResult` what each copy, cut
 *  and paste did. */
export function clipboard(
  onResult?: (result: ClipboardResult) => void
): EditorExtension {
  return (element, store, ctx) =>
    attachClipboard(element, store, {
      toCanvas: ctx.toCanvas,
      visibleRect: ctx.visibleRect,
      // Each is read at each paste, so a theme, a font set, icons or
      // shapes given later measure what is pasted.
      get shapes() {
        return ctx.layoutContext().shapes;
      },
      get measurer() {
        return ctx.layoutContext().measurer;
      },
      get icons() {
        return ctx.layoutContext().icons;
      },
      get theme() {
        return ctx.layoutContext().theme;
      },
      get worker() {
        return ctx.layoutContext().worker;
      },
      get labels() {
        return ctx.layoutContext().labels;
      },
      ...(onResult ? { onResult } : {}),
    });
}
