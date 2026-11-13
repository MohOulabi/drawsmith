/* What every consumer that edits a document takes besides the drawing.
   Editing code: reached only through `@drawsmith/core/edit`. */

import type { DrawingOptions } from '../svg/drawing-options';
import type { CommandEntry } from './commands';
import type { Rule } from './rules';

/**
 * The options of every consumer that edits: the drawing's, the host's
 * rules, which check the document as it is edited, and its commands,
 * which run by name beside the built-ins. Lists, as `shapes` and
 * `layouts` are, checked once per array.
 */
export interface EditingOptions extends DrawingOptions {
  /** The host's own checks on the document, `custom:<name>` (see
   *  `Rule`), for whatever lists problems as people edit. Absent: none. */
  rules?: readonly Rule[] | undefined;
  /** The host's own commands, `custom:<name>`, run by name after the
   *  built-ins, which are always there. Absent: the built-ins alone. */
  commands?: readonly CommandEntry[] | undefined;
}
