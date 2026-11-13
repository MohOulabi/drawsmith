/* Bringing a whole document into the canvas under an `EditorRoot`, as an import
   dialog does: beside the diagram, laid out on its own the way pasted
   Mermaid is, or in the diagram's place. */

import type { DiagramDoc } from '@drawsmith/core';
import { useMemo } from 'react';
import {
  addBeside,
  type InsertContext,
  type InsertResult,
  replaceDoc,
} from '../editor/clipboard';
import { useRootContext } from './context';
import { useEditorSession } from './use-editor';

/** What `useImportDoc` returns. */
export interface ImportDocValue {
  /**
   * Lays `doc` out on its own, keeping any positions it has, and adds it
   * beside the diagram, clear of everything there, as one undo step that
   * selects what it added. Ids are kept where the diagram does not use
   * them.
   */
  beside(doc: DiagramDoc): Promise<InsertResult>;
  /** Puts `doc` in place of the diagram as one undo step, laying it out
   *  first when its nodes are not all placed. */
  replace(doc: DiagramDoc): Promise<InsertResult>;
}

/** Adding a document beside the diagram, or replacing the diagram with
 *  it, measured with the shapes and words of the `EditorRoot`. */
export function useImportDoc(): ImportDocValue {
  const { store, shapes, labels, theme } = useRootContext('useImportDoc');
  const editor = useEditorSession();
  return useMemo(() => {
    const registry = editor?.shapes ?? shapes;
    const context: InsertContext = {
      ...(registry ? { shapes: registry } : {}),
      ...(theme ? { theme } : {}),
      labels: () => labels,
      ...(editor ? { visibleRect: () => editor.viewport.visibleRect() } : {}),
    };
    return {
      beside: doc =>
        addBeside(store, doc, context).then(
          out => out ?? { status: 'error', message: '' }
        ),
      replace: doc => replaceDoc(store, doc, context),
    };
  }, [store, shapes, labels, theme, editor]);
}
