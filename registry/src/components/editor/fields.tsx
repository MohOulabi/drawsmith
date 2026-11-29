'use client';

import type { StoreState } from '@drawsmith/core/edit';
import { MIXED, type Mixed, useDiagramStore } from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { useEditorLabels } from '@/components/editor/labels';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

/*
 * What the inspector's fields share. Each field shows a value and calls a
 * setter, and knows nothing of what it sets. A value the selected elements
 * do not share is `MIXED`: it shows as mixed and is never written back
 * unless a person types a new one. Typed text is kept as a draft and set
 * on Enter or on leaving the field; Escape puts the value back.
 */

/** Whether a key down belongs to an input method rather than to the
 *  person: while a composition is open, and for the Enter that confirms
 *  one, which Safari sends after the composition ends with key code 229. */
export function composing(event: {
  readonly isComposing: boolean;
  readonly keyCode: number;
}): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** `read(state)` of the store under the `EditorRoot`, read again whenever
 *  the store changes. What it returns must be a primitive or an object the
 *  store keeps, so equal values compare the same. */
export function useRead<T>(read: (state: StoreState) => T): T {
  const store = useDiagramStore();
  const get = () => read(store.getState());
  return React.useSyncExternalStore(store.subscribe, get, get);
}

/** The frame every field is drawn in: the input's own look. */
export const FIELD = cn(
  'h-8 w-full min-w-0 rounded-soft border border-rule-strong bg-ground-raised px-2',
  'font-sans text-ui font-medium text-ink placeholder:font-normal placeholder:text-ink-soft',
  'transition-[border-color,box-shadow] duration-(--lw-duration-state) ease-calm',
  'hover:border-ink-soft outline-none focus:border-hand focus:shadow-[0_0_0_1px_var(--lw-hand)]',
  'aria-invalid:edge-hand aria-invalid:border-ink aria-invalid:focus:border-hand',
  'disabled:cursor-not-allowed disabled:border-rule disabled:bg-ground-sunk disabled:text-ink-soft'
);

/** A field's name above it, small and soft. */
export const FIELD_LABEL = 'text-meta leading-snug text-ink-soft';

/** A draft kept while a field is typed in. */
function useDraft(shown: string, commit: (text: string) => void) {
  const [draft, setDraft] = React.useState<string | null>(null);
  return {
    text: draft ?? shown,
    dirty: draft !== null && draft !== shown,
    change: (text: string) => setDraft(text),
    commit: () => {
      if (draft !== null && draft !== shown) commit(draft);
      setDraft(null);
    },
    restore: () => setDraft(null),
  };
}

/** What `TextField` takes. */
export interface TextFieldProps {
  /** The field's name, shown above it as its label. */
  label: string;
  /** The text, `''` for none, or `MIXED`. */
  value: string | Mixed;
  /** Called with new text on Enter or on leaving the field. */
  onCommit(value: string): void;
  /** Several lines: Shift+Enter starts a new one. */
  multiline?: boolean;
  /** Says why typed text cannot be set, or nothing when it can: the
   *  field is framed in ink and the reason is shown under it in words,
   *  and the text is not set until it can be. */
  problem?: (text: string) => string | undefined;
  /** Which way the text reads. Default `auto`. */
  dir?: 'ltr' | 'rtl' | 'auto';
  placeholder?: string;
  className?: string;
  [data: `data-${string}`]: string | undefined;
}

/** A text field that sets its value on Enter or on leaving it, with
 *  Escape putting the old one back. */
export function TextField({
  label,
  value,
  onCommit,
  multiline = false,
  problem,
  dir = 'auto',
  placeholder,
  className,
  ...data
}: TextFieldProps): React.JSX.Element {
  const words = useEditorLabels();
  const id = React.useId();
  const mixed = value === MIXED;
  const draft = useDraft(mixed ? '' : value, onCommit);
  const wrong = draft.dirty ? problem?.(draft.text) : undefined;
  const commit = () => {
    if (wrong === undefined) draft.commit();
  };
  const onKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    if (e.key === 'Enter' && !e.shiftKey && !composing(e.nativeEvent)) {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape' && draft.dirty) {
      e.preventDefault();
      e.stopPropagation();
      draft.restore();
    }
  };
  const field = {
    id,
    value: draft.text,
    dir,
    placeholder: mixed ? words.mixed : placeholder,
    'aria-invalid': wrong !== undefined || undefined,
    'aria-describedby': wrong !== undefined ? `${id}-problem` : undefined,
    onChange: (e: { target: { value: string } }) =>
      draft.change(e.target.value),
    onBlur: commit,
    onKeyDown,
    ...data,
  };
  return (
    <div
      data-slot='inspector-field'
      data-mixed={mixed ? '' : undefined}
      data-refused={wrong !== undefined ? '' : undefined}
      className={cn('grid gap-1', className)}
    >
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      {multiline ? (
        <textarea
          rows={1}
          {...field}
          className={cn(
            FIELD,
            'h-auto min-h-8 resize-none py-[5px] leading-[1.4] [field-sizing:content]'
          )}
        />
      ) : (
        <input type='text' {...field} className={FIELD} />
      )}
      {wrong !== undefined ? (
        <FieldProblem id={`${id}-problem`} text={wrong} />
      ) : null}
    </div>
  );
}

/** Why a field's value cannot be set: in ink, with the query mark and
 *  words, never in a colour of its own. */
export function FieldProblem({
  id,
  text,
  className,
}: {
  id: string;
  text: string;
  className?: string;
}): React.JSX.Element {
  return (
    <p
      id={id}
      data-slot='field-problem'
      className={cn(
        'grid grid-cols-[16px_minmax(0,1fr)] gap-1.5 text-meta leading-[1.4] text-ink',
        className
      )}
    >
      <svg
        viewBox='0 0 20 20'
        width={16}
        height={16}
        aria-hidden='true'
        className='mt-px'
      >
        <path
          d='M10 1.5L18.5 10L10 18.5L1.5 10ZM9 5.6V11H11V5.6ZM9 13V15H11V13Z'
          fill='currentColor'
          fillRule='evenodd'
        />
      </svg>
      <span>{text}</span>
    </p>
  );
}

/** What `NumberField` takes. */
export interface NumberFieldProps {
  /** The field's full name, for assistive technology. */
  label: string;
  /** A letter drawn inside the field at its start (X, Y, W, H); without
   *  one the name is shown above it. */
  axis?: string;
  /** The number, `null` when unset, or `MIXED`. */
  value: number | null | Mixed;
  /** Called with the new number on Enter, on leaving the field and on
   *  each arrow key; `continued` is true for an arrow key that follows
   *  another in the same field, so the setter can make the run one undo
   *  step. */
  onCommit(value: number | null, continued: boolean): void;
  min?: number;
  max?: number;
  /** Where the numbers go round, as an angle does at 360: a number past the
   *  top, typed or stepped by an arrow key, starts again at 0 and one below
   *  0 comes in from the top, so the field holds 0 up to but not this.
   *  Absent: `min` and `max` hold. */
  wrap?: number;
  /** What an arrow key adds; Shift adds ten times as much. Default 1. */
  step?: number;
  /** Whether an empty field sets `null`. Default false: it puts the old
   *  value back. */
  clearable?: boolean;
  /** Shown while the value is `null`: the theme's default. */
  placeholder?: string | undefined;
  className?: string;
  [data: `data-${string}`]: string | undefined;
}

/** Numbers as the fields show them: at most two decimals. */
function shownNumber(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/**
 * A number typed and set on Enter or on leaving the field, or stepped by
 * the arrow keys, each step set at once and a run of them one undo step.
 * It reads left to right in either direction, as numbers do.
 */
export function NumberField({
  label,
  axis,
  value,
  onCommit,
  min,
  max,
  wrap,
  step = 1,
  clearable = false,
  placeholder,
  className,
  ...data
}: NumberFieldProps): React.JSX.Element {
  const words = useEditorLabels();
  const rtl = Direction.useDirection() === 'rtl';
  const id = React.useId();
  const stepping = React.useRef(false);
  const mixed = value === MIXED;
  const clamp = (n: number) =>
    Math.min(
      max ?? Number.POSITIVE_INFINITY,
      Math.max(min ?? Number.NEGATIVE_INFINITY, n)
    );
  // Brought into range, to the hundredths the field shows.
  const round = (n: number) =>
    wrap === undefined
      ? clamp(n)
      : (Math.round((((n % wrap) + wrap) % wrap) * 100) / 100) % wrap;
  const set = (n: number | null, continued: boolean) =>
    onCommit(n === null ? null : round(n), continued);
  const draft = useDraft(
    typeof value === 'number' ? shownNumber(value) : '',
    text => {
      stepping.current = false;
      if (text.trim() === '') {
        if (clearable) set(null, false);
        return;
      }
      const n = Number(
        text.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660))
      );
      if (Number.isFinite(n)) set(n, false);
    }
  );
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const typed = Number(draft.text);
      const base =
        draft.text.trim() !== '' && Number.isFinite(typed)
          ? typed
          : typeof value === 'number'
            ? value
            : // Unset or mixed: a step starts from the default it shows.
              Number(placeholder) || (min ?? 0);
      const by = step * (e.shiftKey ? 10 : 1);
      const next =
        Math.round((base + (e.key === 'ArrowUp' ? by : -by)) * 100) / 100;
      draft.restore();
      set(next, stepping.current);
      stepping.current = true;
    } else if (e.key === 'Enter' && !composing(e.nativeEvent)) {
      e.preventDefault();
      draft.commit();
    } else if (e.key === 'Escape' && draft.dirty) {
      e.preventDefault();
      e.stopPropagation();
      draft.restore();
    } else if (e.key !== 'Shift') stepping.current = false;
  };
  const input = (
    <input
      id={id}
      type='text'
      inputMode='decimal'
      role='spinbutton'
      dir='ltr'
      autoComplete='off'
      spellCheck={false}
      aria-valuenow={typeof value === 'number' ? value : undefined}
      aria-valuemin={min}
      aria-valuemax={max}
      value={draft.text}
      placeholder={mixed ? words.mixed : placeholder}
      className={cn(FIELD, 'tabular-nums')}
      // The number reads left to right; the letter sits at the field's
      // start in the page's direction, so the room for it is on that side.
      style={
        axis === undefined
          ? undefined
          : rtl
            ? { paddingRight: 24 }
            : { paddingLeft: 24 }
      }
      onChange={e => draft.change(e.target.value)}
      onFocus={() => {
        stepping.current = false;
      }}
      onBlur={draft.commit}
      onKeyDown={onKeyDown}
      {...data}
    />
  );
  if (axis !== undefined)
    return (
      // The letter is the field's label, drawn inside it; its full name is
      // read out with it.
      <div
        data-slot='inspector-field'
        data-mixed={mixed ? '' : undefined}
        className={cn('relative', className)}
      >
        <label
          htmlFor={id}
          className='pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-meta text-ink-soft'
        >
          <span aria-hidden='true'>{axis}</span>
          <span className='sr-only'>{label}</span>
        </label>
        {input}
      </div>
    );
  return (
    <div
      data-slot='inspector-field'
      data-mixed={mixed ? '' : undefined}
      className={cn('grid gap-1', className)}
    >
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      {input}
    </div>
  );
}

/** A section of the inspector: fields that belong together under a
 *  heading, divided from the next by a hairline. */
export function InspectorSection({
  title,
  aside,
  children,
  className,
  ...props
}: {
  /** The heading; absent, the section has none. */
  title?: string;
  /** Drawn at the heading's end: a value's name, say. */
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
} & Omit<React.ComponentProps<'section'>, 'title'>): React.JSX.Element {
  const id = React.useId();
  return (
    <section
      data-slot='inspector-section'
      aria-labelledby={title ? id : undefined}
      className={cn(
        'grid gap-2.5 border-b border-rule px-3.5 pt-2.5 pb-3.5',
        className
      )}
      {...props}
    >
      {title ? (
        <div className='flex min-h-5 items-center justify-between gap-2'>
          <h3 id={id} className='text-meta font-[650] text-ink'>
            {title}
          </h3>
          {aside}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** The value a select shows for a field left to the theme. */
const DEFAULT = 'default';

/** A choice from a list, as the inspector draws it: its name above, the
 *  list below; the theme's default first when `byDefault` is given. */
export function ChoiceField<T extends string | number>({
  label,
  field,
  value,
  options,
  onChange,
  byDefault,
  className,
}: {
  label: string;
  field: string;
  value: T | null | Mixed | undefined;
  options: readonly { value: T; label: string; picture?: React.ReactNode }[];
  onChange(value: T | null): void;
  byDefault?: string;
  className?: string;
}): React.JSX.Element {
  const words = useEditorLabels();
  const id = React.useId();
  const current =
    value === MIXED || value === undefined
      ? undefined
      : value === null
        ? byDefault === undefined
          ? undefined
          : DEFAULT
        : String(value);
  return (
    <div
      data-slot='inspector-field'
      data-field={field}
      data-mixed={value === MIXED ? '' : undefined}
      className={cn('grid min-w-0 gap-1', className)}
    >
      <span id={id} className='text-meta leading-snug text-ink-soft'>
        {label}
      </span>
      <Select
        {...(current === undefined ? { value: '' } : { value: current })}
        onValueChange={next => {
          if (next === DEFAULT) onChange(null);
          else {
            const found = options.find(o => String(o.value) === next);
            if (found) onChange(found.value);
          }
        }}
      >
        <SelectTrigger aria-labelledby={id}>
          <SelectValue placeholder={value === MIXED ? words.mixed : ''} />
        </SelectTrigger>
        <SelectContent>
          {byDefault !== undefined ? (
            <SelectItem value={DEFAULT}>{byDefault}</SelectItem>
          ) : null}
          {options.map(o => (
            <SelectItem key={String(o.value)} value={String(o.value)}>
              <span className='flex items-center gap-2'>
                {o.picture}
                {o.label}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
