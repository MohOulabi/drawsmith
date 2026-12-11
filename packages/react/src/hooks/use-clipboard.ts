/* Copy and cut of the selection from a button or a menu item. The canvas's
   own clipboard runs inside the browser's copy and cut events, which a
   click on a control outside the canvas never sends to it, so a control
   writes through the asynchronous clipboard instead: the same fragment as
   text, which a paste on the canvas reads back. Paste is not offered: the
   browser hands over what the clipboard holds only inside its own paste
   event, or after asking for permission. */

import {
  contextFor,
  deleteElements,
  runUnderPolicy,
  type StoreState,
} from '@drawsmith/core/edit';
import { leavingFragment } from '@drawsmith/dom/edit';
import { useMemo } from 'react';
import { useRootContext, useStoreSelector } from './context';

/** What `useClipboard` returns. */
export interface ClipboardValue {
  /** True when something is selected, so there is something to copy. */
  readonly canCopy: boolean;
  /** True when something selected can be deleted, so a cut removes it;
   *  false while the policy keeps it from being deleted. */
  readonly canCut: boolean;
  /** Writes the selection to the clipboard as text. Call it from a click
   *  or a key, which the browser requires; resolves to false when nothing
   *  was selected, the store's `onExport` refused, or the browser
   *  refused. */
  copy(): Promise<boolean>;
  /** Copies the selection and deletes it as one undo step once the
   *  clipboard has it; does nothing while `canCut` is false. */
  cut(): Promise<boolean>;
}

interface WritableClipboard {
  writeText(text: string): Promise<void>;
}

function clipboard(): WritableClipboard | null {
  return typeof navigator === 'undefined'
    ? null
    : ((navigator as { clipboard?: WritableClipboard }).clipboard ?? null);
}

/** Whether deleting the selection would remove anything: locked elements
 *  stay, and the policy may keep anything from being deleted. */
export function deletable(s: StoreState): boolean {
  if (s.selection.length === 0) return false;
  const ctx = contextFor(s.doc, {
    selection: s.selection,
    entered: s.entered,
    policy: s.policy,
  });
  return runUnderPolicy(ctx, deleteElements, {}).ops.length > 0;
}

/** Copy and cut of the selection for controls beside the canvas. Re-renders
 *  only when `canCopy` or `canCut` changes. */
export function useClipboard(): ClipboardValue {
  const { store } = useRootContext('useClipboard');
  const canCopy = useStoreSelector(store, s => s.selection.length > 0, []);
  const canCut = useStoreSelector(store, deletable, []);
  return useMemo(() => {
    const write = (): Promise<boolean> => {
      const { doc, selection, policy, kinds } = store.getState();
      // What the store's `onExport` lets out, or nothing when it refuses.
      const fragment = leavingFragment(doc, selection, policy, kinds);
      const target = clipboard();
      if (!fragment || !target) return Promise.resolve(false);
      // Called before anything is awaited, so Safari still counts the
      // click that asked for it.
      return target.writeText(JSON.stringify(fragment)).then(
        () => true,
        () => false
      );
    };
    return {
      canCopy,
      canCut,
      copy: write,
      cut: () =>
        (deletable(store.getState()) ? write() : Promise.resolve(false)).then(
          done => {
            if (done) store.run(deleteElements, {});
            return done;
          }
        ),
    };
  }, [store, canCopy, canCut]);
}
