'use client';

import { useState } from 'react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

/** The event a page sends to an example's code to show lines of a file:
 *  `detail` names the file (a tab's value) and the lines, from 1. */
export const SHOW_LINES = 'drawsmith:show-lines';

/** What `SHOW_LINES` carries. */
export interface ShowLines {
  file: string;
  lines: number[];
}

/** One of a block's notes, as the list under it shows it. */
export interface NoteItem {
  n: number;
  line: number;
  text: string;
}

/** Whether the reader asked for less motion. */
function still(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Shows lines of a code block: tints them, opens the fold they are in,
 * and scrolls the block's own box, never the page, so the first of them is
 * in view. `lines` count from 1, as the block's `data-line` does.
 */
export function pointAt(figure: Element | null, lines: readonly number[]) {
  if (!figure) return;
  for (const el of figure.querySelectorAll('.line.pointed'))
    el.classList.remove('pointed');
  const els = lines
    .map(n => figure.querySelector<HTMLElement>(`.line[data-line="${n}"]`))
    .filter((el): el is HTMLElement => el !== null);
  for (const el of els) {
    el.classList.add('pointed');
    const fold = el.closest('details');
    if (fold && !fold.open) fold.open = true;
  }
  const pre = figure.querySelector('pre');
  const first = els[0];
  const last = els[els.length - 1];
  if (!pre || !first || !last || pre.scrollHeight <= pre.clientHeight) return;
  const top = first.offsetTop;
  const bottom = last.offsetTop + last.offsetHeight;
  const room = pre.clientHeight;
  const target =
    bottom - top < room ? top - (room - (bottom - top)) / 2 : top - 16;
  pre.scrollTo({
    top: Math.max(0, target),
    behavior: still() ? 'auto' : 'smooth',
  });
}

/**
 * A note's marker on its line: a numbered button that opens the note in
 * a popover, by click, tap, Enter or Space. Escape closes it and gives
 * focus back to the marker. Opening it shows which line it is on.
 */
export function NoteMarker({ n, text }: { n: number; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          className='code-note'
          aria-label={`Note ${n}`}
          data-note={n}
          onClick={event => {
            const line = event.currentTarget.closest('.line');
            const at = Number(line?.getAttribute('data-line'));
            if (!open && at)
              pointAt(event.currentTarget.closest('figure'), [at]);
          }}
        >
          {n}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side='top'
        align='start'
        className='code-note-pop'
        aria-label={`Note ${n}`}
        data-note-pop={n}
      >
        <p>{text}</p>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The notes of a block as a numbered list under it, each with its line:
 * the way to them for a phone, a keyboard, a screen reader and a printed
 * page. Choosing one shows its line in the block.
 */
export function CodeNotes({ notes }: { notes: readonly NoteItem[] }) {
  return (
    <div className='code-notes'>
      <p className='code-notes-title'>In this code</p>
      <ol>
        {notes.map(note => (
          <li key={note.n} value={note.n}>
            <button
              type='button'
              data-note-item={note.n}
              onClick={event =>
                pointAt(event.currentTarget.closest('figure'), [note.line])
              }
            >
              <span className='code-notes-line'>Line {note.line}</span>{' '}
              {note.text}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * A step's pointer at lines of an example's code, in the prose: pressing
 * it opens that file's tab in the example and shows the lines inside the
 * code box. The page itself does not move, and focus stays here.
 */
export function LinesButton({
  example,
  file,
  lines,
  said,
}: {
  example: string;
  file: string;
  lines: number[];
  /** The lines in words: "the marked lines 12 to 18". */
  said: string;
}) {
  const [status, setStatus] = useState('');
  return (
    <>
      <button
        type='button'
        className='code-lines'
        data-lines-example={example}
        data-lines-file={file}
        data-lines={lines.join(' ')}
        onClick={() => {
          const tabs = document.querySelector(
            `section[data-example="${CSS.escape(example)}"] .code-tabs`
          );
          tabs?.dispatchEvent(
            new CustomEvent(SHOW_LINES, { detail: { file, lines } })
          );
          setStatus(tabs ? `Showing ${file}, ${said}, in the example.` : '');
        }}
      >
        <code>{file}</code>, {said}
      </button>
      <span role='status' className='sr-only'>
        {status}
      </span>
    </>
  );
}
