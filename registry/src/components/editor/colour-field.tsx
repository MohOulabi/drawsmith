'use client';

import type { Color, DiagramDoc, HexColor, PaletteKey } from '@drawsmith/core';
import { MIXED, type Mixed } from '@drawsmith/react/edit';
import { Direction, RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import * as React from 'react';
import { ColourPicker } from '@/components/colour-picker';
import { FIELD_LABEL, useRead } from '@/components/editor/fields';
import { useEditorLabels } from '@/components/editor/labels';
import { ChevronDownIcon } from '@/components/icons/chevron-down';
import {
  PIGMENTS,
  type Swatches,
  swatchStyle,
  useSwatches,
} from '@/components/swatch-picker';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cssToHex, readHex } from '@/lib/colour';
import { cn } from '@/lib/utils';

/** What the picker in a colour field's popover is given. */
export interface ColorPickerProps {
  /** The colour in force: a palette key or a hex colour, `null` for the
   *  theme's default, or `MIXED`. */
  value: Color | null | Mixed;
  /** Sets the colour; `null` gives it back to the theme. Each call is one
   *  undo step, except that with `continued` it joins the step the last
   *  call made, so a drag or a run of keys is one step. */
  onChange(value: Color | null, continued?: boolean): void;
  /** The field's name, for the picker's own accessible name. */
  label: string;
  /** What `null` is called for this field. Absent: the theme's default. */
  unset?: string;
}

/** At most this many of the document's own colours are offered. */
const USED_MAX = 6;

const used = new WeakMap<DiagramDoc, string>();
/** The hex colours a document's elements and background use, most used
 *  first, then in the order met, as one string of up to `USED_MAX`. */
function usedColours(doc: DiagramDoc): string {
  const known = used.get(doc);
  if (known !== undefined) return known;
  const counts = new Map<string, number>();
  const count = (c: unknown) => {
    const hex = typeof c === 'string' && c.startsWith('#') ? readHex(c) : null;
    if (hex) counts.set(hex, (counts.get(hex) ?? 0) + 1);
  };
  for (const list of [doc.nodes, doc.edges, doc.groups ?? []])
    for (const el of list) {
      const style = el.style as
        | { color?: unknown; fill?: unknown; textColor?: unknown }
        | undefined;
      count(style?.color);
      count(style?.fill);
      count(style?.textColor);
    }
  count(doc.background);
  // Map keeps the order met, and the sort is stable.
  const text = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, USED_MAX)
    .map(([hex]) => hex)
    .join(' ');
  used.set(doc, text);
  return text;
}

const isPigment = (v: unknown): v is PaletteKey =>
  typeof v === 'string' && (PIGMENTS as readonly string[]).includes(v);

/** The value a colour is chosen by among the swatches. */
function swatchValue(value: Color | null | Mixed): string {
  if (value === MIXED) return '';
  if (value === null) return 'default';
  return isPigment(value) ? value : (readHex(value) ?? value);
}

/** The name a person reads for a pigment: the editor's own word for it,
 *  else the theme's name. */
function pigmentName(
  pigments: Partial<Record<PaletteKey, string>> | undefined,
  swatches: Swatches,
  key: PaletteKey
): string {
  return pigments?.[key] ?? swatches[key].name;
}

/** A small square of a colour: a pigment as the theme draws it, a hex
 *  colour, the theme's own (a square crossed by a hairline) or several
 *  (a dash). */
function Chip({
  value,
  className,
}: {
  value: Color | null | Mixed;
  className?: string;
}): React.JSX.Element {
  const swatches = useSwatches();
  const pigment = isPigment(value) ? value : null;
  return (
    <span
      data-slot='colour-chip'
      aria-hidden='true'
      className={cn(
        'relative size-4 shrink-0 overflow-hidden rounded-soft border border-rule-strong',
        typeof value === 'string' ? undefined : 'bg-ground-raised',
        className
      )}
      style={
        pigment
          ? swatchStyle(swatches[pigment])
          : typeof value === 'string'
            ? { backgroundColor: value }
            : undefined
      }
    >
      {value === null || value === MIXED ? (
        <svg
          viewBox='0 0 16 16'
          className='absolute inset-0 size-full text-ink-soft'
          aria-hidden='true'
        >
          <path
            d={value === null ? 'M0 16L16 0' : 'M4.5 8H11.5'}
            stroke='currentColor'
            strokeWidth={value === null ? 1 : 1.4}
          />
        </svg>
      ) : null}
    </span>
  );
}

/** A swatch in the popover: a radio button the colour's size. */
function Swatch({
  value,
  name,
  children,
  className,
  style,
}: {
  value: string;
  name: string;
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}): React.JSX.Element {
  return (
    <RadioGroupPrimitive.Item
      value={value}
      aria-label={name}
      title={name}
      data-slot='colour-swatch'
      data-colour={value}
      style={style}
      className={cn(
        'relative aspect-square w-full cursor-pointer overflow-hidden rounded-soft border border-rule p-0',
        'outline-offset-1 transition-[outline-color] duration-(--lw-duration-state) ease-calm',
        'hover:outline-(length:--lw-stroke-hand) hover:outline-hand hover:outline-solid',
        'data-[state=checked]:outline-(length:--lw-stroke-hand) data-[state=checked]:outline-ink data-[state=checked]:outline-solid',
        'focus-visible:outline-(length:--lw-stroke-hand) focus-visible:outline-hand focus-visible:outline-solid data-[state=checked]:focus-visible:outline-hand',
        className
      )}
    >
      {children}
    </RadioGroupPrimitive.Item>
  );
}

/** The registry's own picker in a colour field. Only a colour of the
 *  document's own is shown as set; for a pigment the area and hue start
 *  from the pigment as the page draws it now (read from a swatch of it, so
 *  it is that mode's colour, and its hex is the field's placeholder), and
 *  for the default or a mixed selection they start from a neutral grey
 *  with no thumb, the field empty and saying which. */
function BuiltInPicker({
  value,
  onChange,
  label,
  unset: none,
}: ColorPickerProps): React.JSX.Element {
  const words = useEditorLabels();
  const swatches = useSwatches();
  const probe = React.useRef<HTMLSpanElement>(null);
  const [drawn, setDrawn] = React.useState<HexColor | null>(null);
  const pigment = isPigment(value) ? value : null;
  // Read on every render, so a change of mode while open is read too.
  React.useLayoutEffect(() => {
    const el = probe.current;
    const next =
      pigment && el ? cssToHex(getComputedStyle(el).backgroundColor) : null;
    setDrawn(was => (was === next ? was : next));
  });
  const own = typeof value === 'string' && !pigment ? readHex(value) : null;
  const unset =
    value === MIXED
      ? words.mixed
      : value === null
        ? (none ?? words.byDefault)
        : pigment
          ? pigmentName(words.pigments, swatches, pigment)
          : undefined;
  return (
    <>
      <span
        ref={probe}
        aria-hidden='true'
        className='hidden'
        style={pigment ? swatchStyle(swatches[pigment]) : undefined}
      />
      <ColourPicker
        aria-label={label}
        value={own}
        from={pigment ? drawn : null}
        placeholder={pigment ? (drawn ?? undefined) : unset}
        unsetText={unset}
        labels={words.colourPicker}
        onValueChange={onChange}
      />
    </>
  );
}

/** What `ColourChoices` takes. */
export interface ColourChoicesProps {
  /** The colour's name, for the swatches and the picker. */
  label: string;
  /** A palette key or hex colour, `null` for the theme's, or `MIXED`. */
  value: Color | null | Mixed;
  /** Sets the colour; see `ColorPickerProps.onChange`. */
  onChange(value: Color | null, continued?: boolean): void;
  /** A picker of the host's own in place of the registry's. */
  colorPicker?: React.ComponentType<ColorPickerProps> | undefined;
  /** What `null` is called for this field. Absent: the theme's default. */
  unset?: string;
}

/**
 * What a colour field's popover holds: the theme's default and the eight
 * pigments as one row of swatches, the hex colours the document already
 * uses under them, and then the picker. The selection bar shows the same
 * in its own popover.
 */
export function ColourChoices({
  label,
  value,
  onChange,
  colorPicker: Picker = BuiltInPicker,
  unset,
}: ColourChoicesProps): React.JSX.Element {
  const words = useEditorLabels();
  const swatches = useSwatches();
  return (
    <>
      <RadioGroupPrimitive.Root
        data-slot='colour-swatches'
        aria-label={label}
        orientation='horizontal'
        value={swatchValue(value)}
        onValueChange={next =>
          onChange(next === 'default' ? null : (next as PaletteKey))
        }
        className='grid grid-cols-9 gap-1'
      >
        <Swatch
          value='default'
          name={unset ?? words.byDefault}
          className='bg-ground-raised'
        >
          <svg
            viewBox='0 0 16 16'
            preserveAspectRatio='none'
            className='absolute inset-0 size-full text-ink-soft'
            aria-hidden='true'
          >
            <path
              d='M0 16L16 0'
              stroke='currentColor'
              strokeWidth={1}
              vectorEffect='non-scaling-stroke'
            />
          </svg>
        </Swatch>
        {PIGMENTS.map(key => (
          <Swatch
            key={key}
            value={key}
            name={pigmentName(words.pigments, swatches, key)}
            style={swatchStyle(swatches[key])}
          />
        ))}
      </RadioGroupPrimitive.Root>
      <UsedColours
        label={words.usedColours}
        value={swatchValue(value)}
        onChange={onChange}
      />
      <div className='border-t border-rule pt-3'>
        <Picker
          value={value}
          onChange={onChange}
          label={label}
          {...(unset === undefined ? {} : { unset })}
        />
      </div>
    </>
  );
}

/** What `ColourField` takes. */
export interface ColourFieldProps {
  /** The field's name, at the start of its row. */
  label: string;
  /** Says which field this is, as `data-field`. */
  field: string;
  /** A palette key or hex colour, `null` for the theme's, or `MIXED`. */
  value: Color | null | Mixed;
  /** Sets the colour; see `ColorPickerProps.onChange`. */
  onChange(value: Color | null, continued?: boolean): void;
  /** A picker of the host's own in place of the registry's. */
  colorPicker?: React.ComponentType<ColorPickerProps> | undefined;
  /** What `null` is called for this field. Absent: the theme's default. */
  unset?: string;
  className?: string;
}

/**
 * One colour as one row: its name at the start, and at the end a button
 * showing the colour as a chip with its name (the pigment's, the hex of a
 * colour of the document's own, "Default" or "Mixed"). The button opens a
 * popover with the theme's default and the eight pigments as one row of
 * swatches, the hex colours this document already uses under them, and
 * then the picker. A mixed value is never written back unless a colour
 * is chosen.
 */
export function ColourField({
  label,
  field,
  value,
  onChange,
  colorPicker: Picker = BuiltInPicker,
  unset,
  className,
}: ColourFieldProps): React.JSX.Element {
  const words = useEditorLabels();
  const swatches = useSwatches();
  const id = React.useId();
  const [open, setOpen] = React.useState(false);
  // The popover opens beside the row, over the canvas next to the panel.
  const rtl = Direction.useDirection() === 'rtl';
  const pigment = isPigment(value) ? value : null;
  const named =
    value === MIXED
      ? words.mixed
      : value === null
        ? (unset ?? words.byDefault)
        : pigment
          ? pigmentName(words.pigments, swatches, pigment)
          : (readHex(value) ?? value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div
          data-slot='inspector-field'
          data-field={field}
          data-mixed={value === MIXED ? '' : undefined}
          className={cn(
            'flex min-h-8 items-center justify-between gap-2',
            className
          )}
        >
          <span id={`${id}-label`} className={FIELD_LABEL}>
            {label}
          </span>
          <PopoverTrigger asChild>
            <button
              type='button'
              data-slot='colour-trigger'
              aria-labelledby={`${id}-label ${id}-name`}
              className={cn(
                'flex h-8 max-w-[62%] min-w-0 cursor-pointer items-center gap-2 rounded-soft border border-transparent ps-1.5 pe-1 text-meta text-ink',
                'transition-[border-color,background-color] duration-(--lw-duration-state) ease-calm',
                'outline-none hover:border-rule-strong hover:bg-ground-raised focus-visible:focus-ring',
                'data-[state=open]:border-rule-strong data-[state=open]:bg-ground-raised'
              )}
            >
              <Chip value={value} />
              <span
                id={`${id}-name`}
                data-slot='colour-name'
                dir={
                  pigment || value === null || value === MIXED
                    ? undefined
                    : 'ltr'
                }
                className={cn(
                  'truncate',
                  pigment || (value !== null && value !== MIXED)
                    ? 'font-medium'
                    : 'text-ink-soft'
                )}
              >
                {named}
              </span>
              <ChevronDownIcon size={14} className='text-ink-soft' />
            </button>
          </PopoverTrigger>
          <PopoverContent
            side={rtl ? 'right' : 'left'}
            align='start'
            sideOffset={22}
            aria-label={label}
            data-colour-field={field}
            className='w-[264px] gap-3 p-3'
          >
            <ColourChoices
              label={label}
              value={value}
              onChange={onChange}
              colorPicker={Picker}
              {...(unset === undefined ? {} : { unset })}
            />
          </PopoverContent>
        </div>
      </PopoverAnchor>
    </Popover>
  );
}

/** The hex colours this document already uses, shown only when it uses
 *  any. */
function UsedColours({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange(value: Color): void;
}): React.JSX.Element | null {
  const id = React.useId();
  const text = useRead(s => usedColours(s.doc));
  if (text === '') return null;
  const colours = text.split(' ') as HexColor[];
  return (
    <div data-slot='colour-used' className='grid gap-1.5'>
      <span id={id} className={FIELD_LABEL}>
        {label}
      </span>
      <RadioGroupPrimitive.Root
        aria-labelledby={id}
        orientation='horizontal'
        value={colours.includes(value as HexColor) ? value : ''}
        onValueChange={next => onChange(next as HexColor)}
        className='grid grid-cols-9 gap-1'
      >
        {colours.map(hex => (
          <Swatch
            key={hex}
            value={hex}
            name={hex}
            className='border-rule-strong'
            style={{ backgroundColor: hex }}
          />
        ))}
      </RadioGroupPrimitive.Root>
    </div>
  );
}
