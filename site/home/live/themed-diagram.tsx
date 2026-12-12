'use client';

// The theme section's drawing, loaded when the section nears the view:
// the shop's checkout drawn in the theme chosen. The two themes of a
// host's own are the very ones the section shows the code of.

import type { Theme } from '@drawsmith/core/theme';
import { Diagram } from '@drawsmith/react';
import * as React from 'react';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { COPY, type Lang } from '../copy';
import { blueprint } from '../snippets/theme-blueprint';
import { classic } from '../snippets/theme-classic';
import { checkoutDoc } from '../sources';

/** One choice: the theme drawn with, the mode, and the ground round the
 *  drawing. */
interface ThemeChoice {
  theme: Theme;
  colors: 'light' | 'dark';
  /** The `data-theme` the drawing's frame sets, for Lineweight. */
  mode?: 'light' | 'dark';
  /** The ground round a host's own theme: its background. */
  ground?: string;
}

const CHOICES: Record<
  'lineweight' | 'dark' | 'blueprint' | 'classic',
  ThemeChoice
> = {
  lineweight: { theme: LINEWEIGHT_THEME, colors: 'light', mode: 'light' },
  dark: { theme: LINEWEIGHT_THEME, colors: 'dark', mode: 'dark' },
  blueprint: { theme: blueprint, colors: 'light', ground: '#14324f' },
  classic: { theme: classic, colors: 'light', ground: '#f4f6f6' },
};

export default function ThemedDiagram({
  lang,
  id,
}: {
  lang: Lang;
  id: keyof typeof CHOICES;
}): React.JSX.Element {
  const t = COPY[lang];
  const choice = CHOICES[id];
  const doc = React.useMemo(() => checkoutDoc(lang), [lang]);
  return (
    <div
      className='theme-stage'
      data-theme={choice.mode}
      data-choice={id}
      style={choice.ground ? { background: choice.ground } : undefined}
    >
      <Diagram
        className='theme-diagram'
        doc={doc}
        theme={choice.theme}
        colors={choice.colors}
        title={t.themes.names[id]}
      />
    </div>
  );
}
