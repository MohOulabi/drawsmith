/* Bringing a whole document into the canvas under an `EditorRoot`, as an import
   dialog does: beside the diagram, laid out on its own the way pasted
   Mermaid is, or in the diagram's place. */

import type { DiagramDoc, Point } from '@drawsmith/core';
import type { StepOptions } from '@drawsmith/core/edit';
import {
  addBeside,
  type ImportFrom,
  type InsertContext,
  type InsertResult,
  replaceDoc,
} from '@drawsmith/dom/edit';
import { useMemo } from 'react';
import { useRootContext } from './context';
import { useSessionOf } from './use-editor';

/** What `useImportDoc` returns. */
export interface ImportDocValue {
  /**
   * Lays `doc` out on its own, keeping any positions it has, and adds it
   * beside the diagram, clear of everything there, as one undo step that
   * selects what it added. Ids are kept where the diagram does not use
   * them. `options.step` names the undo step (a template's name, say);
   * absent, it is named as a paste. `options.at`, a point on the canvas,
   * puts the top left of what is added there instead, as a drop does.
   * The root's `onImport` is asked first, told `options.format` (absent:
   * `drawsmith`) and `options.warnings`, and a refusal resolves to
   * an error whose message is `refused`, with nothing changed.
   */
  beside(
    doc: DiagramDoc,
    options?: StepOptions & { readonly at?: Point } & ImportFrom
  ): Promise<InsertResult>;
  /** Puts `doc` in place of the diagram as one undo step, a mind map or a
   *  sequence diagram as one region, laying it out first when its nodes
   *  are not all placed. `options.step` names the step, and `onImport` is
   *  asked first, as for `beside`. */
  replace(
    doc: DiagramDoc,
    options?: StepOptions & ImportFrom
  ): Promise<InsertResult>;
}

/** Adding a document beside the diagram, or replacing the diagram with
 *  it, measured with the shapes and words of the `EditorRoot`. */
export function useImportDoc(): ImportDocValue {
  const { store, shapes, labels, theme } = useRootContext('useImportDoc');
  const editor = useSessionOf('useImportDoc');
  return useMemo(() => {
    const registry = editor?.shapes ?? shapes;
    const context: InsertContext = {
      ...(registry ? { shapes: registry } : {}),
      ...(theme ? { theme } : {}),
      labels: () => labels,
      ...(editor ? { visibleRect: () => editor.viewport.visibleRect() } : {}),
    };
    return {
      beside: (doc, options) =>
        addBeside(store, doc, context, options).then(
          out => out ?? { status: 'error', message: '' }
        ),
      replace: (doc, options) => replaceDoc(store, doc, context, options),
    };
  }, [store, shapes, labels, theme, editor]);
}
