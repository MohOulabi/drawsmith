'use client';

import type { HistoryStep as EngineStep } from '@drawsmith/core/edit';
import {
  stepLabel,
  useAbilities,
  useHistory,
  useLabels,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { composing } from '@/components/editor/fields';
import { useEditorLabels } from '@/components/editor/labels';
import { cn } from '@/lib/utils';

/** Rows drawn beyond each end of the view, so a quick scroll shows no
 *  gap. */
const OVERSCAN = 8;
/** The height taken before the list is measured. */
const UNMEASURED = 320;

/** One step of history, for a host that records its own steps. */
export interface HistoryStep {
  /** Unique among the steps. */
  readonly id: string;
  /** What the step did, in a few words. */
  readonly label: React.ReactNode;
  /** A line under it: who and when, say. */
  readonly note?: React.ReactNode;
  /** Whether the step was undone and can be redone. */
  readonly undone?: boolean;
}

/** What `HistoryList` takes. */
export interface HistoryListProps
  extends Omit<React.ComponentProps<'section'>, 'children'> {
  /**
   * The steps to list, newest first, for a host that keeps its own record
   * of them. Absent, the list shows the editor's own history: every step
   * it can undo and redo, by name, and a press on one goes to it.
   */
  steps?: readonly HistoryStep[];
  /** Goes back or forward to a step of `steps`; absent, they are not
   *  buttons. */
  onJump?: (id: string) => void;
  /** Every row's height in pixels. Default 30, or 44 on a touch screen. */
  rowHeight?: number;
  /** Classes for every row, after its own: read its state from its
   *  `data-*` attributes (`data-[current]:`, `data-[undone]:`). */
  rowClassName?: string;
  /** What a row of the editor's own history shows as its label, in place
   *  of the step's name in the editor's words; its glyph and its note
   *  stay. A host's `steps` carry labels of their own. */
  renderRow?: (row: HistoryRow, state: HistoryRowState) => React.ReactNode;
}

/** One row of the editor's history, for `renderRow`. */
export interface HistoryRow {
  /** The step, or null for the row before every step kept. */
  readonly step: EngineStep | null;
  /** Its label in the editor's words. */
  readonly label: string;
}

/** How a history row stands, for `renderRow`. Each that holds is also on
 *  the row as a `data-*` attribute. */
export interface HistoryRowState {
  /** The diagram stands just after this row. */
  readonly current: boolean;
  /** Undone, and so redone by going to it. */
  readonly undone: boolean;
  /** The row the list's keys are on. */
  readonly active: boolean;
}

function defaultRowHeight(): number {
  return typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches
    ? 44
    : 30;
}

/** Where a row stands against the document now. */
type Place = 'redoable' | 'now' | 'undoable' | 'start';

/** One row of the editor's history. */
interface Entry {
  /** The step, or null for the row before every step kept. */
  readonly step: EngineStep | null;
  readonly place: Place;
  /** Whether the document stands just after this row. */
  readonly here: boolean;
  readonly label: string;
}

/** The glyph at the start of a row: the place now in ink, steps before it
 *  as hairline squares, steps undone as dashed ones. */
function PlaceGlyph({ place }: { place: Place }): React.JSX.Element {
  return (
    <span
      aria-hidden='true'
      className={cn(
        'block size-[9px] shrink-0',
        place === 'now'
          ? 'bg-ink'
          : place === 'redoable'
            ? 'border-[1.25px] border-dashed border-generated'
            : 'border-[1.25px] border-rule-strong'
      )}
    />
  );
}

/** The glyph of a host's own row. */
function HostRow({
  step,
  onJump,
  className,
}: {
  step: HistoryStep;
  onJump: ((id: string) => void) | undefined;
  className: string | undefined;
}): React.JSX.Element {
  return (
    <li
      data-slot='history-row'
      data-step={step.id}
      data-undone={step.undone ? '' : undefined}
      className={cn(
        'grid grid-cols-[16px_minmax(0,1fr)] items-start gap-x-2 gap-y-0.5 border-b border-dotted border-rule py-2 leading-[1.45] last:border-b-0',
        className
      )}
    >
      <span className='mt-[5px]'>
        <PlaceGlyph place={step.undone ? 'redoable' : 'undoable'} />
      </span>
      <span className={cn(step.undone ? 'text-generated-ink' : 'text-ink')}>
        {onJump ? (
          <button
            type='button'
            className='cursor-pointer rounded-soft text-start outline-none hover:text-hand-ink focus-visible:focus-ring'
            onClick={() => onJump(step.id)}
          >
            {step.label}
          </button>
        ) : (
          step.label
        )}
      </span>
      <span
        data-slot='history-note'
        className='col-start-2 text-meta text-ink-soft'
      >
        {step.note}
      </span>
    </li>
  );
}

/**
 * The history list, for the lists column under the element list, newest
 * first: the steps you undid above the diagram as it is now, in a quieter
 * tone, the step the diagram stands at marked, and the earlier steps
 * below it, down to the diagram as it was opened. Each step is labelled in
 * the editor's words (`stepLabel`), and a press on a row, or Enter on it,
 * takes the diagram there in one change. It is one tab stop: Up and Down
 * move between rows, Home and End go to the ends, and the row reached is
 * said. Only the rows in view are in the page. When the history limit has
 * dropped older steps, the end of the list says so. A host that records
 * its own steps passes them as `steps`.
 */
export function HistoryList({
  steps,
  onJump,
  rowHeight: given,
  rowClassName,
  renderRow,
  className,
  ...props
}: HistoryListProps): React.JSX.Element {
  const words = useEditorLabels();
  const labels = useLabels();
  const history = useHistory();
  // A read-only editor shows its steps and goes to none of them.
  const { readOnly } = useAbilities();
  const { undoSteps, redoSteps, dropped } = history;
  const id = React.useId();
  const headingId = `${id}-heading`;
  const list = React.useRef<HTMLDivElement>(null);
  const [coarse] = React.useState(defaultRowHeight);
  const rowHeight = given ?? coarse;
  const [scroll, setScroll] = React.useState(0);
  const [height, setHeight] = React.useState(0);
  const [active, setActive] = React.useState<number | null>(null);
  const [said, setSaid] = React.useState('');

  const rows = React.useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    const labelOf = (s: EngineStep) => stepLabel(s.name, labels);
    for (let i = redoSteps.length - 1; i >= 0; i--) {
      const step = redoSteps[i] as EngineStep;
      out.push({ step, place: 'redoable', here: false, label: labelOf(step) });
    }
    undoSteps.forEach((step, i) => {
      out.push({
        step,
        place: i === 0 ? 'now' : 'undoable',
        here: i === 0,
        label: labelOf(step),
      });
    });
    out.push({
      step: null,
      place: undoSteps.length === 0 ? 'now' : 'start',
      here: undoSteps.length === 0,
      label: dropped > 0 ? words.historyEarliest : words.historyStart,
    });
    return out;
  }, [undoSteps, redoSteps, dropped, labels, words]);
  const here = redoSteps.length;

  React.useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight);
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  /** Scrolls the list so row `i` is in view, without moving focus. */
  const reveal = React.useCallback(
    (i: number) => {
      const el = list.current;
      if (!el || i < 0) return;
      const top = i * rowHeight;
      const view = el.clientHeight || UNMEASURED;
      let next = el.scrollTop;
      if (top < next) next = top;
      else if (top + rowHeight > next + view) next = top + rowHeight - view;
      if (next !== el.scrollTop) el.scrollTop = next;
      setScroll(next);
    },
    [rowHeight]
  );

  // The row the diagram stands at stays in view as steps come and go.
  React.useEffect(() => reveal(here), [here, reveal]);

  const at =
    active === null ? -1 : Math.max(0, Math.min(rows.length - 1, active));
  const go = (i: number) => {
    const to = Math.max(0, Math.min(rows.length - 1, i));
    setActive(to);
    reveal(to);
  };
  const jump = (i: number) => {
    const row = rows[i];
    if (!row) return;
    setActive(i);
    if (readOnly) return;
    if (!row.here) history.goTo(row.step ? row.step.id : null);
    setSaid(words.historyWent(row.label));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const key = e.key;
    let handled = true;
    if (key === 'ArrowDown') go(at < 0 ? here : at + 1);
    else if (key === 'ArrowUp') go(at < 0 ? here : at - 1);
    else if (key === 'Home') go(0);
    else if (key === 'End') go(rows.length - 1);
    else if ((key === 'Enter' || key === ' ') && !composing(e.nativeEvent)) {
      if (at >= 0) jump(at);
    } else handled = false;
    if (handled) e.preventDefault();
  };

  if (steps)
    return (
      <section
        data-slot='history-list'
        aria-labelledby={headingId}
        className={cn('flex min-h-0 flex-col', className)}
        {...props}
      >
        <h2
          id={headingId}
          className='flex shrink-0 items-center justify-between px-3.5 pt-2.5 pb-1.5 text-meta font-[650] text-ink'
        >
          {words.history}
          <span className='font-medium text-ink-soft'>{words.newestFirst}</span>
        </h2>
        <ol
          data-slot='history-rows'
          className='m-0 min-h-0 flex-1 list-none overflow-y-auto px-3.5 pb-3.5 text-ui'
        >
          {steps.map(step => (
            <HostRow
              key={step.id}
              step={step}
              onJump={onJump}
              className={rowClassName}
            />
          ))}
        </ol>
      </section>
    );

  const view = height || UNMEASURED;
  const first = Math.max(0, Math.floor(scroll / rowHeight) - OVERSCAN);
  const last = Math.min(
    rows.length,
    Math.ceil((scroll + view) / rowHeight) + OVERSCAN
  );
  const shown: number[] = [];
  for (let i = first; i < last; i++) shown.push(i);
  if (at >= 0 && (at < first || at >= last)) shown.push(at);
  const optionId = (i: number) => `${id}-row-${i}`;
  return (
    <section
      data-slot='history-list'
      aria-labelledby={headingId}
      className={cn('flex min-h-0 flex-col', className)}
      {...props}
    >
      <h2
        id={headingId}
        className='flex shrink-0 items-center justify-between px-3.5 pt-2.5 pb-1.5 text-meta font-[650] text-ink'
      >
        {words.history}
        <span className='font-medium text-ink-soft'>{words.newestFirst}</span>
      </h2>
      <div
        ref={list}
        data-slot='history-rows'
        role='listbox'
        aria-labelledby={headingId}
        aria-activedescendant={at >= 0 ? optionId(at) : undefined}
        tabIndex={0}
        className='relative min-h-0 flex-1 overflow-y-auto px-3.5 pb-2 text-ui outline-none focus-visible:focus-ring-inset'
        onKeyDown={onKeyDown}
        onFocus={e => {
          if (e.target === list.current && active === null) go(here);
        }}
        onScroll={e => setScroll(e.currentTarget.scrollTop)}
      >
        <div
          role='presentation'
          className='relative'
          style={{ height: rows.length * rowHeight }}
        >
          {shown.map(i => {
            const row = rows[i] as Entry;
            return (
              // The listbox has focus and names this row with
              // aria-activedescendant, so rows take no focus and their keys
              // are the listbox's; a press on the row goes to it.
              // biome-ignore lint/a11y/useFocusableInteractive: see above
              // biome-ignore lint/a11y/useKeyWithClickEvents: see above
              <div
                key={row.step ? row.step.id : 'start'}
                id={optionId(i)}
                role='option'
                aria-selected={row.here}
                aria-disabled={readOnly || undefined}
                data-slot='history-row'
                data-history={row.place}
                data-step={row.step ? row.step.id : undefined}
                data-current={row.here ? '' : undefined}
                data-undone={row.place === 'redoable' ? '' : undefined}
                data-active={i === at ? '' : undefined}
                className={cn(
                  'absolute inset-x-0 flex cursor-pointer items-center gap-2 border-b border-dotted border-rule',
                  'hover:text-hand-ink data-[active]:bg-ground-sunk',
                  row.place === 'redoable' ? 'text-generated-ink' : 'text-ink',
                  row.here && 'font-semibold',
                  rowClassName
                )}
                style={{ top: i * rowHeight, height: rowHeight }}
                onClick={() => jump(i)}
              >
                <PlaceGlyph place={row.here ? 'now' : row.place} />
                <span
                  data-slot='history-title'
                  className='min-w-0 flex-1 truncate'
                >
                  {renderRow?.(
                    { step: row.step, label: row.label },
                    {
                      current: row.here,
                      undone: row.place === 'redoable',
                      active: i === at,
                    }
                  ) ?? row.label}
                </span>
                {row.here || row.place === 'redoable' ? (
                  <span
                    data-slot='history-note'
                    className='shrink-0 text-meta font-medium text-ink-soft'
                  >
                    {row.here ? words.historyHere : words.historyUndone}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        {dropped > 0 ? (
          <p
            data-slot='history-dropped'
            className='m-0 pt-2 text-meta text-ink-soft'
          >
            {words.historyDropped(dropped)}
          </p>
        ) : null}
      </div>
      <p role='status' className='sr-only'>
        {said}
      </p>
    </section>
  );
}
