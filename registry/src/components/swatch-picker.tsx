'use client';

import type { PaletteKey } from '@drawsmith/core';
import { type Swatch, type Theme, themeSwatches } from '@drawsmith/core/theme';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import * as React from 'react';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { cn } from '@/lib/utils';

/** The pigments in the order the inspector shows them: Graphite first, then
 *  round the colour wheel from red. */
export const PIGMENTS: readonly PaletteKey[] = [
  'slate',
  'rose',
  'amber',
  'emerald',
  'teal',
  'sky',
  'indigo',
  'violet',
];

/** Each pigment's name, by the engine's palette key. */
export const PIGMENT_NAMES: Readonly<Record<PaletteKey, string>> = {
  slate: 'Graphite',
  rose: 'Madder',
  amber: 'Ochre',
  emerald: 'Terre verte',
  teal: 'Verdigris',
  sky: 'Woad',
  indigo: 'Iron gall',
  violet: 'Folium',
};

/** The pigments' names in Arabic, for a page that passes them as `names`. */
export const PIGMENT_NAMES_AR: Readonly<Record<PaletteKey, string>> = {
  slate: 'غرافيت',
  rose: 'فُوّة',
  amber: 'مَغْرة',
  emerald: 'أخضر ترابي',
  teal: 'زنجار',
  sky: 'نيلة',
  indigo: 'حبر العفص',
  violet: 'أرجوان',
};

/** Each palette key's swatch, by key. */
export type Swatches = Readonly<Record<PaletteKey, Swatch>>;

const swatchesByTheme = new WeakMap<Theme, Swatches>();

/** A theme's palette as `themeSwatches` gives it, by key, worked out once
 *  for each theme. */
export function swatchesOf(theme: Theme): Swatches {
  let known = swatchesByTheme.get(theme);
  if (!known) {
    known = Object.fromEntries(
      themeSwatches(theme).map(s => [s.key, s])
    ) as Record<PaletteKey, Swatch>;
    swatchesByTheme.set(theme, known);
  }
  return known;
}

/** The theme swatches are painted from: `EditorShell` gives its own, so
 *  every swatch inside an editor shows that theme's palette; elsewhere it
 *  is `LINEWEIGHT_THEME`, unless a page gives another. */
export const SwatchThemeContext: React.Context<Theme> =
  React.createContext<Theme>(LINEWEIGHT_THEME);

/** The swatches of the theme in force, by key. */
export function useSwatches(): Swatches {
  return swatchesOf(React.useContext(SwatchThemeContext));
}

/** How a swatch is painted: its two colours as `--lw-swatch-light` and
 *  `--lw-swatch-dark`, and the one of the mode shown as its background,
 *  as the colour scheme there says (the stylesheet sets it with the
 *  mode), so a swatch shows what the diagram draws in either mode. */
export function swatchStyle(swatch: Swatch): React.CSSProperties {
  return {
    '--lw-swatch-light': swatch.light.color,
    '--lw-swatch-dark': swatch.dark.color,
    backgroundColor:
      'light-dark(var(--lw-swatch-light), var(--lw-swatch-dark))',
  } as React.CSSProperties;
}

/** What the swatch picker takes. */
export interface SwatchPickerProps
  extends Omit<
    React.ComponentProps<typeof RadioGroupPrimitive.Root>,
    'value' | 'defaultValue' | 'onValueChange' | 'children'
  > {
  /** The chosen pigment, or none (a mixed selection, say). */
  value?: PaletteKey | null;
  defaultValue?: PaletteKey;
  onValueChange?: (value: PaletteKey) => void;
  /** The pigments offered, in order; all eight by default. */
  pigments?: readonly PaletteKey[];
  /** Each pigment's name, read out and shown as the swatch's title; the
   *  theme's names by default. */
  names?: Readonly<Record<PaletteKey, string>>;
  /** Anything else a swatch should carry, by pigment. */
  swatchProps?: Partial<
    Record<
      PaletteKey,
      Omit<
        React.ComponentProps<typeof RadioGroupPrimitive.Item>,
        'value' | 'className' | 'children'
      >
    >
  >;
}

/**
 * The pigments as a row of swatches, for a host that offers only them. It
 * is a radio group: one tab stop, the arrow keys move the choice (mirrored
 * in a right-to-left page), and each swatch is read out by its pigment's name. The chosen
 * swatch is marked by an ink ring standing off it, so it reads without
 * telling the colours apart; the hand's ring shows on hover and on focus.
 * Each swatch is painted from the theme in force (`SwatchThemeContext`),
 * in the mode shown.
 */
export function SwatchPicker({
  value,
  defaultValue,
  onValueChange,
  pigments = PIGMENTS,
  names,
  swatchProps,
  className,
  ...props
}: SwatchPickerProps): React.JSX.Element {
  const swatches = useSwatches();
  return (
    <RadioGroupPrimitive.Root
      data-slot='swatch-picker'
      value={value === undefined ? undefined : (value ?? '')}
      defaultValue={defaultValue}
      onValueChange={next => onValueChange?.(next as PaletteKey)}
      orientation='horizontal'
      className={cn('flex flex-wrap gap-1.5', className)}
      {...props}
    >
      {pigments.map(key => (
        <RadioGroupPrimitive.Item
          key={key}
          value={key}
          aria-label={names?.[key] ?? swatches[key].name}
          title={names?.[key] ?? swatches[key].name}
          data-slot='swatch'
          data-pigment={key}
          {...swatchProps?.[key]}
          style={{
            ...swatchProps?.[key]?.style,
            ...swatchStyle(swatches[key]),
          }}
          className={cn(
            'size-6 cursor-pointer rounded-soft border border-rule p-0',
            'outline-offset-1 transition-[outline-color] duration-(--lw-duration-state) ease-calm',
            'hover:outline-(length:--lw-stroke-hand) hover:outline-hand hover:outline-solid',
            'data-[state=checked]:outline-(length:--lw-stroke-hand) data-[state=checked]:outline-ink data-[state=checked]:outline-solid',
            'focus-visible:outline-(length:--lw-stroke-hand) focus-visible:outline-hand focus-visible:outline-solid focus-visible:outline-offset-1 data-[state=checked]:focus-visible:outline-hand',
            'disabled:cursor-not-allowed disabled:opacity-40'
          )}
        />
      ))}
    </RadioGroupPrimitive.Root>
  );
}
