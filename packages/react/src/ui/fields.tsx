/* The inspector's controls: each shows a value and calls a setter, and
   knows nothing of what it sets, so a host binds one to any hook. A value
   that differs across the selection is `MIXED` and shows as mixed. Typed
   text and numbers are kept as a draft and set on Enter or on leaving the
   field; Escape puts the old value back. */

import { type Color, PALETTE_KEYS, type PaletteKey } from '@drawsmith/core';
import { MIXED, type Mixed } from '@drawsmith/react/edit';
import {
  type ComponentType,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { composing } from './composing';
import { useUiLabels } from './labels';
import { classOf, dataOf, type PartClassName } from './parts';
import { useRoving } from './roving';

/** The state of a field, for `className` and `data-*`. */
export interface FieldState {
  /** The selected elements differ. */
  readonly mixed: boolean;
}

/** Props of `Inspector.Field`. */
export interface InspectorFieldProps {
  /** The field's name, shown as its label. */
  label: string;
  /** The control, given the id its label names. */
  children: (id: string) => ReactNode;
  /** Shown beside the label, such as the word for mixed. */
  note?: ReactNode;
  className?: PartClassName<FieldState>;
  mixed?: boolean;
}

/** A label and a control on one row. */
export function InspectorField(props: InspectorFieldProps): ReactElement {
  const id = useId();
  const state: FieldState = { mixed: props.mixed === true };
  return (
    <div
      className={classOf('drawsmith-ui-field', props.className, state)}
      {...dataOf(state)}
    >
      <label
        className='drawsmith-ui-field-label'
        htmlFor={id}
        id={`${id}-label`}
      >
        {props.label}
        {props.note}
      </label>
      {props.children(id)}
    </div>
  );
}

/** A draft kept while a field is typed in: the value shown, and what
 *  Enter, leaving the field and Escape do with it. */
function useDraft<T>(
  value: T | Mixed,
  show: (value: T) => string,
  commit: (text: string) => void
) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === MIXED ? '' : show(value);
  return {
    text: draft ?? shown,
    change: (text: string) => setDraft(text),
    commit: () => {
      if (draft !== null && draft !== shown) commit(draft);
      setDraft(null);
    },
    restore: () => setDraft(null),
  };
}

/** Props of `Inspector.Text`. */
export interface InspectorTextProps {
  label: string;
  /** The text, `''` for none, or `MIXED`. */
  value: string | Mixed;
  /** Called with new text on Enter or on leaving the field. */
  onCommit(value: string): void;
  /** Several lines: Shift+Enter starts a new one. */
  multiline?: boolean;
  className?: PartClassName<FieldState>;
}

/** A text field that sets its value on Enter or on leaving it. */
function InspectorText(props: InspectorTextProps): ReactElement {
  const words = useUiLabels();
  const mixed = props.value === MIXED;
  const draft = useDraft(props.value, v => v, props.onCommit);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !composing(e.nativeEvent)) {
      e.preventDefault();
      draft.commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      draft.restore();
    }
  };
  const field = {
    className: 'drawsmith-ui-input',
    value: draft.text,
    placeholder: mixed ? words.mixed : undefined,
    dir: 'auto',
    onChange: (e: { target: { value: string } }) =>
      draft.change(e.target.value),
    onBlur: draft.commit,
    onKeyDown,
  };
  return (
    <InspectorField
      label={props.label}
      mixed={mixed}
      {...(props.className ? { className: props.className } : {})}
    >
      {id =>
        props.multiline ? (
          <textarea id={id} rows={2} {...field} />
        ) : (
          <input id={id} type='text' {...field} />
        )
      }
    </InspectorField>
  );
}

/** Props of `Inspector.Number`. */
export interface InspectorNumberProps {
  label: string;
  /** The number, `null` when unset, or `MIXED`. */
  value: number | null | Mixed;
  /** Called with the new number on Enter, on leaving the field and on each
   *  arrow key. `continued` is true for an arrow key that follows another
   *  in the same field, so the setter may make the run one undo step. */
  onCommit(value: number | null, continued: boolean): void;
  min?: number;
  max?: number;
  /** What an arrow key adds; Shift adds ten times as much. Default 1. */
  step?: number;
  /** Whether an empty field sets `null`. Default false: it puts the old
   *  value back. */
  clearable?: boolean;
  /** Shown while the value is `null`, such as the theme's default. */
  placeholder?: string | undefined;
  className?: PartClassName<FieldState>;
}

/** A number field: typed and set on Enter or on leaving it, or stepped by
 *  the arrow keys, each step set at once. */
function InspectorNumber(props: InspectorNumberProps): ReactElement {
  const words = useUiLabels();
  const stepping = useRef(false);
  const mixed = props.value === MIXED;
  const clamp = (n: number) =>
    Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, n));
  const set = (n: number | null, continued: boolean) =>
    props.onCommit(n === null ? null : clamp(n), continued);
  const draft = useDraft(
    props.value,
    v => (v === null ? '' : String(Math.round(v * 100) / 100)),
    text => {
      stepping.current = false;
      if (text.trim() === '') {
        if (props.clearable) set(null, false);
        return;
      }
      const n = Number(text);
      if (Number.isFinite(n)) set(n, false);
    }
  );
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const typed = Number(draft.text);
      const base =
        draft.text.trim() !== '' && Number.isFinite(typed)
          ? typed
          : typeof props.value === 'number'
            ? props.value
            : // Unset: a step starts from the default it shows.
              Number(props.placeholder) || (props.min ?? 0);
      const by = (props.step ?? 1) * (e.shiftKey ? 10 : 1);
      const next =
        Math.round((base + (e.key === 'ArrowUp' ? by : -by)) * 100) / 100;
      draft.restore();
      set(next, stepping.current);
      stepping.current = true;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      draft.commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      draft.restore();
    }
  };
  return (
    <InspectorField
      label={props.label}
      mixed={mixed}
      {...(props.className ? { className: props.className } : {})}
    >
      {id => (
        <input
          id={id}
          className='drawsmith-ui-input drawsmith-ui-number'
          type='number'
          step='any'
          min={props.min}
          max={props.max}
          value={draft.text}
          placeholder={mixed ? words.mixed : props.placeholder}
          onChange={e => draft.change(e.target.value)}
          onFocus={() => {
            stepping.current = false;
          }}
          onBlur={draft.commit}
          onKeyDown={onKeyDown}
        />
      )}
    </InspectorField>
  );
}

/** One choice of `Inspector.Select`. */
export interface SelectOption<T> {
  readonly value: T;
  readonly label: string;
}

/** Props of `Inspector.Select`. */
export interface InspectorSelectProps<T extends string | number> {
  label: string;
  /** The choice in force, `null` for none, or `MIXED`. */
  value: T | null | Mixed;
  options: readonly SelectOption<T>[];
  /** Called with the choice made; `null` for the `none` choice. */
  onChange(value: T | null): void;
  /** The name of a first choice that sets `null`. Absent: none. */
  none?: string;
  className?: PartClassName<FieldState>;
}

const MIXED_CHOICE = '\u0000mixed';
const NONE_CHOICE = '\u0000none';

/** A choice among a few values, as the browser's own select. */
function InspectorSelect<T extends string | number>(
  props: InspectorSelectProps<T>
): ReactElement {
  const words = useUiLabels();
  const mixed = props.value === MIXED;
  const current =
    props.value === MIXED
      ? MIXED_CHOICE
      : props.value === null
        ? NONE_CHOICE
        : String(props.value);
  return (
    <InspectorField
      label={props.label}
      mixed={mixed}
      {...(props.className ? { className: props.className } : {})}
    >
      {id => (
        <select
          id={id}
          className='drawsmith-ui-input drawsmith-ui-select'
          value={current}
          onChange={e => {
            const v = e.target.value;
            if (v === NONE_CHOICE) props.onChange(null);
            else {
              const o = props.options.find(c => String(c.value) === v);
              if (o) props.onChange(o.value);
            }
          }}
        >
          {mixed ? (
            <option value={MIXED_CHOICE} disabled>
              {words.mixed}
            </option>
          ) : null}
          {props.none !== undefined || current === NONE_CHOICE ? (
            <option value={NONE_CHOICE}>{props.none ?? ''}</option>
          ) : null}
          {props.options.map(o => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </InspectorField>
  );
}

/** Props of `Inspector.Toggle`. */
export interface InspectorToggleProps {
  label: string;
  /** On, off (`false` or `null`), or `MIXED`. */
  value: boolean | null | Mixed;
  onChange(value: boolean): void;
  className?: PartClassName<FieldState>;
}

/** A checkbox, shown half set when the selection is mixed. */
function InspectorToggle(props: InspectorToggleProps): ReactElement {
  const box = useRef<HTMLInputElement>(null);
  const mixed = props.value === MIXED;
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <InspectorField
      label={props.label}
      mixed={mixed}
      {...(props.className ? { className: props.className } : {})}
    >
      {id => (
        <input
          ref={box}
          id={id}
          className='drawsmith-ui-check'
          type='checkbox'
          checked={props.value === true}
          onChange={e => props.onChange(e.target.checked)}
        />
      )}
    </InspectorField>
  );
}

/** What a host's own colour picker is given in the swatches' slot. */
export interface ColorPickerProps {
  /** The colour in force: a palette key or a hex colour, `null` for the
   *  theme's default, or `MIXED`. */
  value: Color | null | Mixed;
  /** Sets the colour; `null` clears it. */
  onChange(value: Color | null): void;
  /** The field's name, for the picker's own accessible name. */
  label: string;
}

/** The state of a swatch, for `className` and `data-*`. */
export interface SwatchState {
  /** The colour in force. */
  readonly pressed: boolean;
}

/** Props of `Inspector.Swatches`. */
export interface InspectorSwatchesProps {
  label: string;
  /** A palette key or a hex colour, `null` for the default, or `MIXED`. */
  value: string | null | Mixed;
  onChange(value: Color | null): void;
  /** The keys to offer, in order. Absent: the theme's palette. */
  palette?: readonly PaletteKey[];
  /** A host's own picker for the same value and setter, drawn after the
   *  swatches. The kit ships none. */
  colorPicker?: ComponentType<ColorPickerProps> | undefined;
  className?: PartClassName<FieldState>;
  swatchClassName?: PartClassName<SwatchState>;
}

/**
 * The theme's colours as swatches, with "default" first to clear the
 * colour. Swatches set palette keys, so what they colour follows the
 * theme. One tab stop: the arrow keys move between swatches.
 */
function InspectorSwatches(props: InspectorSwatchesProps): ReactElement {
  const words = useUiLabels();
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = useRoving(group, 'horizontal');
  const mixed = props.value === MIXED;
  const Picker = props.colorPicker;
  const swatch = (key: PaletteKey | null) => {
    const state: SwatchState = { pressed: !mixed && props.value === key };
    return (
      <button
        key={key ?? ''}
        type='button'
        data-drawsmith-ui-item=''
        tabIndex={-1}
        className={classOf('drawsmith-ui-swatch', props.swatchClassName, state)}
        {...dataOf(state)}
        data-colour={key ?? undefined}
        aria-label={key ? words.colorName(key) : words.byDefault}
        aria-pressed={state.pressed}
        style={key ? { background: `var(--drawsmith-${key})` } : undefined}
        onClick={() => props.onChange(key)}
      >
        {key ? null : (
          <svg viewBox='0 0 16 16' width={16} height={16} aria-hidden='true'>
            <path d='M3 13L13 3' stroke='currentColor' strokeWidth={1.5} />
          </svg>
        )}
      </button>
    );
  };
  return (
    <InspectorField
      label={props.label}
      mixed={mixed}
      note={
        mixed ? (
          <span className='drawsmith-ui-field-note'> {words.mixed}</span>
        ) : null
      }
      {...(props.className ? { className: props.className } : {})}
    >
      {id => (
        <div className='drawsmith-ui-colour'>
          {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this groups toggle buttons */}
          <div
            ref={group}
            id={id}
            role='group'
            aria-labelledby={`${id}-label`}
            className='drawsmith-ui-swatches'
            onKeyDown={onKeyDown}
          >
            {swatch(null)}
            {(props.palette ?? PALETTE_KEYS).map(swatch)}
          </div>
          {Picker ? (
            <Picker
              value={props.value as Color | null | Mixed}
              onChange={props.onChange}
              label={props.label}
            />
          ) : null}
        </div>
      )}
    </InspectorField>
  );
}

export {
  InspectorNumber,
  InspectorSelect,
  InspectorSwatches,
  InspectorText,
  InspectorToggle,
};
