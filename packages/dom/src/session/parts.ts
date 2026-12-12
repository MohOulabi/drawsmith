/* What every editing consumer takes besides its own settings: the
   drawing's options and the editing ones (`EditingOptions` in
   `@drawsmith/core/edit`), the host's marks, and code to attach.
   `createEditor`, `Canvas`, `EditorRoot` and the editors built on them
   extend it, so a consumer that lacks one fails to compile. */

import type { MarkOptions } from '@drawsmith/core';
import type { EditingOptions } from '@drawsmith/core/edit';
import type { SnapOptions } from '../snap';
import type { EditorExtension } from './extension';
import type { FeelOptions } from './feel';

/** What a host chooses about snapping while a person drags, moves a
 *  bend, resizes or places a shape: how far a snap reaches in screen
 *  pixels (`distance`, 6 when absent, kept between 1 and 32), and each
 *  kind of snap, on unless false: lining up (`align`), matching gaps
 *  (`spacing`), and a resized box taking the width or height of a box in
 *  its row or column (`sameSize`). The fields are the snap module's own
 *  (`SnapOptions`). */
export type SnappingOptions = Pick<
  SnapOptions,
  'distance' | 'align' | 'spacing' | 'sameSize'
>;

/** The options every editing consumer takes. */
export interface EditorBaseOptions extends EditingOptions, MarkOptions {
  /** Code to attach to the session, such as a clipboard of the host's own:
   *  each is given the element, the store and a small context, and returns
   *  what undoes it. They are attached in the list's order, before the
   *  clipboard, and taken off in the reverse order when the session ends.
   *  A changed list reaches a running session in place: what was taken
   *  out is taken off first, then what was added is attached, by
   *  identity, so keep the list stable (a module constant). One that
   *  throws is warned of once and left out; the editor goes on. */
  extensions?: readonly EditorExtension[] | undefined;
  /** Snapping and the guides it draws. Absent: on. An object says how
   *  far it reaches and which kinds are on. `false` turns all of it off,
   *  the grid included, exactly as holding Cmd (Ctrl elsewhere) does for
   *  one drag; a host that wants the grid alone turns the kinds off
   *  instead. A changed value reaches a running session in place
   *  (`setSnapping`), from the next pointer move. */
  snapping?: SnappingOptions | false | undefined;
  /** How the editor feels in the hand: every distance, size and timing
   *  of handles, connection points, drags, fingers and the view, each
   *  field optional over `DEFAULT_FEEL`. A size drawn and the area a
   *  press finds it in are set together. A changed value reaches a
   *  running session in place (`setFeel`), from the next press. */
  feel?: FeelOptions | undefined;
  /** Copy, cut and paste on the element: an extension the session
   *  attaches itself, after the host's own. Absent or true: on. False:
   *  off, for a host with a clipboard of its own, which it passes in
   *  `extensions`. This is the one way to turn it off. Read when the
   *  session starts: a later value reaches only a session started after
   *  it, so a canvas keeps the clipboard it started with. */
  clipboard?: boolean | undefined;
}

/** What a running session takes again in place (`setDefinitions`): the
 *  host's definitions, its default layout, kinds, icons and extensions. Each key given replaces what the session had, `undefined`
 *  included; a key left out keeps it. */
export type SessionDefinitions = Pick<
  EditingOptions,
  | 'shapes'
  | 'layouts'
  | 'defaultLayout'
  | 'kinds'
  | 'icons'
  | 'rules'
  | 'commands'
> &
  Pick<EditorBaseOptions, 'extensions'>;
