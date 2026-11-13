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
