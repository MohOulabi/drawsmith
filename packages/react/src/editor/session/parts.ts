/* What every editing consumer takes besides its own settings: the
   drawing's options and the editing ones (`EditingOptions` in
   `@drawsmith/core/edit`), the host's marks, and code to attach.
   `createEditor`, `Canvas`, `EditorRoot` and the editors built on them
   extend it, so a consumer that lacks one fails to compile. */

import type { EditingOptions } from '@drawsmith/core/edit';
import type { MarkOptions } from '../../diagram/marks';
import type { EditorExtension } from './extension';

/** The options every editing consumer takes. */
export interface EditorBaseOptions extends EditingOptions, MarkOptions {
  /** Code to attach to the session, such as a clipboard of the host's own:
   *  each is given the element, the store and a small context, and returns
   *  what undoes it. A changed list reaches a running session in place:
   *  what was taken out is taken off and what was added is attached, by
   *  identity, so keep the list stable (a module constant). */
  extensions?: readonly EditorExtension[] | undefined;
}

/** What a running session takes again in place (`setDefinitions`): the
 *  host's definitions, icons and extensions. Each key given replaces what the session had, `undefined`
 *  included; a key left out keeps it. */
export type SessionDefinitions = Pick<
  EditingOptions,
  'shapes' | 'layouts' | 'icons' | 'rules' | 'commands'
> &
  Pick<EditorBaseOptions, 'extensions'>;
