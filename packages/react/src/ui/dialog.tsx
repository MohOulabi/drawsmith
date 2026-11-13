/* The frame the kit's dialogs share: the browser's own modal <dialog>,
   with a heading that names it and a button that closes it. Escape and a
   press on the backdrop close it too, and the browser gives focus back to
   whatever had it before. Safari does not focus a button a click presses,
   and the press takes focus from the canvas, so a dialog opened from a
   button had nothing to give focus back to: then the canvas has it. */

import { useEditorSession } from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { useUiLabels } from './labels';
import { classOf, dataOf, type PartClassName } from './parts';

/** Opens `dialog` as a modal while `open` holds and closes it otherwise;
 *  `onClosed` is told when it closes by itself (Escape). `refocus` is
 *  called when, however it closed, the browser left focus on nothing or
 *  inside the closed dialog. */
export function useModal(
  dialog: RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClosed: () => void,
  refocus?: () => void
): void {
  const latest = useRef(onClosed);
  latest.current = onClosed;
  const lost = useRef(refocus);
  lost.current = refocus;
  const wanted = useRef(open);
  wanted.current = open;
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    } else if (!open && el.open) closeDialog(el);
  }, [dialog, open]);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const closed = () => {
      const doc = el.ownerDocument;
      const now = doc.activeElement;
      // WebKit fires `close` with focus still on the closed dialog's
      // button, and lets it fall to the page just after.
      if (!now || now === doc.body || el.contains(now)) lost.current?.();
      if (wanted.current) latest.current();
    };
    el.addEventListener('close', closed);
    return () => el.removeEventListener('close', closed);
  }, [dialog]);
}

/** True for a press on a modal dialog's backdrop: outside its box, which
 *  the browser hands to the dialog itself. */
export function onBackdrop(e: MouseEvent<HTMLDialogElement>): boolean {
  if (e.target !== e.currentTarget) return false;
  const r = e.currentTarget.getBoundingClientRect();
  return (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  );
}

/** Closes a dialog, in engines with and without `close`. */
export function closeDialog(el: HTMLDialogElement): void {
  if (typeof el.close === 'function') el.close();
  else el.removeAttribute('open');
}

/** The state of a dialog, for `className` and `data-*`. */
export interface DialogState {
  readonly open: boolean;
}

/** Props of the dialog frame. */
export interface DialogFrameProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The heading, which names the dialog. */
  title: string;
  /** The part's own class, before the host's. */
  base: string;
  className?: PartClassName<DialogState> | undefined;
  style?: CSSProperties | undefined;
  /** Drawn only while it is open. */
  children?: ReactNode;
}

/** A modal dialog with a heading and a close button. */
export function DialogFrame(props: DialogFrameProps): ReactElement {
  const words = useUiLabels();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { onOpenChange } = props;
  const editor = useEditorSession();
  useModal(
    ref,
    props.open,
    () => onOpenChange(false),
    () => editor?.focus()
  );
  const state: DialogState = { open: props.open };
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a press on the backdrop closes it; Escape does the same from the keyboard
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={classOf(
        `drawsmith-ui-dialog ${props.base}`,
        props.className,
        state
      )}
      {...dataOf(state)}
      style={props.style}
      onClick={e => {
        if (onBackdrop(e)) onOpenChange(false);
      }}
    >
      <div className='drawsmith-ui-dialog-head'>
        <h2 id={titleId} className='drawsmith-ui-dialog-title'>
          {props.title}
        </h2>
        <button
          type='button'
          className='drawsmith-ui-button drawsmith-ui-dialog-close'
          onClick={() => onOpenChange(false)}
        >
          {words.close}
        </button>
      </div>
      {props.open ? props.children : null}
    </dialog>
  );
}

/** Read by a screen reader, never seen; inline, so it holds without the
 *  stylesheet. */
export const HIDDEN: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};
