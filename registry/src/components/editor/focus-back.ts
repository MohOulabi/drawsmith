'use client';

import { useEditorSession } from '@drawsmith/react/edit';
import * as React from 'react';

/**
 * A dialog's `onCloseAutoFocus` that gives focus to the canvas when the
 * dialog would leave it nowhere. A dialog gives focus back to what had it
 * when it opened, but Safari does not focus a button on a click, so a
 * dialog opened by a press on one gives focus back to the page itself,
 * where no key reaches the editor. It looks in the frame after the dialog
 * has given focus back, and leaves focus alone wherever else it went.
 */
export function useFocusBack(): () => void {
  const editor = useEditorSession();
  return React.useCallback(() => {
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (!now || now === document.body || !now.isConnected) editor?.focus();
    });
  }, [editor]);
}

/**
 * Focus for a dialog whose actions change the diagram, as using a
 * template or an import does: call `acted` when one has, and the dialog's
 * `onCloseAutoFocus` gives focus to the canvas, where Delete and the
 * arrow keys reach what it added and selected, rather than back to the
 * button that opened the dialog. A dialog closed without acting gives
 * focus back as `useFocusBack` does.
 */
export function useFocusAfterAction(): {
  acted(): void;
  onCloseAutoFocus(event: Event): void;
} {
  const editor = useEditorSession();
  const back = useFocusBack();
  const done = React.useRef(false);
  return React.useMemo(
    () => ({
      acted() {
        done.current = true;
      },
      onCloseAutoFocus(event: Event) {
        if (!done.current || !editor) {
          back();
          return;
        }
        done.current = false;
        event.preventDefault();
        editor.focus();
      },
    }),
    [editor, back]
  );
}
