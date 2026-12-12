// @vitest-environment happy-dom
/* The registry's colour swatches are painted from the theme in force: the
   editor shell's own theme, else Lineweight's, each swatch the colour of
   the mode shown and named by the theme. With Lineweight's theme they are
   the stylesheet's pigments, so the picker looks as the tokens drew it. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DiagramDoc, PaletteKey } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { createTheme, type Theme } from '@drawsmith/core/theme';
import { EditorRoot } from '@drawsmith/react/edit';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ColourChoices } from '@/components/editor/colour-field';
import {
  PIGMENTS,
  SwatchPicker,
  SwatchThemeContext,
  swatchesOf,
  swatchStyle,
  useSwatches,
} from '@/components/swatch-picker';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';

afterEach(cleanup);

/** The two colours a swatch is painted with, light then dark. */
function painted(el: Element | null): string {
  const style = (el as HTMLElement | null)?.style;
  return style
    ? `${style.getPropertyValue('--lw-swatch-light')} ${style.getPropertyValue('--lw-swatch-dark')}`
    : '';
}

const CSS = readFileSync(
  join(
    import.meta.dirname,
    '..',
    'registry',
    'src',
    'styles',
    'lineweight.css'
  ),
  'utf8'
);

/** The plain hex values a block of the stylesheet sets, by name. */
function tokens(from: string): Map<string, string> {
  const start = CSS.indexOf(from);
  const block = CSS.slice(start, CSS.indexOf('\n}', start));
  const out = new Map<string, string>();
  for (const [, name, value] of block.matchAll(
    /(--lw-[\w-]+):\s*(#[0-9a-f]+);/g
  ))
    out.set(name as string, value as string);
  return out;
}

const PIGMENT_TOKEN: Record<PaletteKey, string> = {
  slate: 'graphite',
  rose: 'madder',
  amber: 'ochre',
  emerald: 'terre-verte',
  teal: 'verdigris',
  sky: 'woad',
  indigo: 'iron-gall',
  violet: 'folium',
};

/** A host's theme whose palette is its own in both modes, with names. */
function hostTheme(light: string, dark: string, name: string): Theme {
  const palette = Object.fromEntries(PIGMENTS.map(k => [k, light]));
  return createTheme(
    {
      light: { palette: { ...palette, rose: light } },
      dark: { palette: { ...palette, rose: dark } },
      paletteNames: { rose: name },
    } as Parameters<typeof createTheme>[0],
    LINEWEIGHT_THEME
  );
}

const DOC: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', label: 'A' }],
  edges: [],
} as DiagramDoc;

function inRoot(children: ReactNode, theme: Theme): ReactNode {
  return (
    <EditorRoot store={createDiagramStore({ doc: DOC })} theme={theme}>
      <SwatchThemeContext.Provider value={theme}>
        {children}
      </SwatchThemeContext.Provider>
    </EditorRoot>
  );
}

describe('the swatches of the default theme', () => {
  it("are the stylesheet's pigments in Galley and Lampblack, the dark graphite being the drawing's", () => {
    const galley = tokens(
      '/* ------------------------------------------------------------ Galley */'
    );
    const lampblack = tokens("[data-theme='dark'] {");
    const swatches = swatchesOf(LINEWEIGHT_THEME);
    for (const key of PIGMENTS) {
      const token = `--lw-pigment-${PIGMENT_TOKEN[key]}`;
      expect(swatches[key].light.color, key).toBe(galley.get(token));
      // Lampblack lifts the drawing's graphite so its lines read on the
      // dark ground; a swatch shows what the drawing draws.
      expect(swatches[key].dark.color, key).toBe(
        lampblack.get(key === 'slate' ? '--lw-drawing-slate' : token)
      );
    }
  });

  it('are named as the pigments, and a swatch outside an editor is painted from them', () => {
    const { container } = render(<SwatchPicker />);
    const rose = container.querySelector<HTMLElement>('[data-pigment=rose]');
    expect(rose?.getAttribute('aria-label')).toBe('Madder');
    expect(painted(rose)).toBe('#a03e46 #da8184');
  });
});

/** What `useSwatches` gave on each render. */
const seen: unknown[] = [];
function Probe(): null {
  seen.push(useSwatches());
  return null;
}

describe("the swatches of a host's theme", () => {
  it("paint each swatch in the colour picker in the theme's light and dark colours, by the theme's name", () => {
    const theme = hostTheme('#112233', '#ddeeff', 'Brand red');
    const { container } = render(
      inRoot(
        <ColourChoices label='Stroke' value='rose' onChange={() => {}} />,
        theme
      )
    );
    const rose = container.querySelector<HTMLElement>(
      '[data-slot=colour-swatch][data-colour=rose]'
    );
    expect(rose?.getAttribute('aria-label')).toBe('Brand red');
    expect(painted(rose)).toBe('#112233 #ddeeff');
    expect(swatchStyle(swatchesOf(theme).rose).backgroundColor).toBe(
      'light-dark(var(--lw-swatch-light), var(--lw-swatch-dark))'
    );
  });

  it('follow a theme changed while the editor runs', () => {
    const first = hostTheme('#112233', '#ddeeff', 'One');
    const second = hostTheme('#445566', '#aabbcc', 'Two');
    const shown = (): string =>
      painted(
        document.querySelector('[data-slot=colour-swatch][data-colour=rose]')
      );
    const { rerender } = render(
      inRoot(
        <ColourChoices label='Fill' value={null} onChange={() => {}} />,
        first
      )
    );
    expect(shown()).toBe('#112233 #ddeeff');
    rerender(
      inRoot(
        <ColourChoices label='Fill' value={null} onChange={() => {}} />,
        second
      )
    );
    expect(shown()).toBe('#445566 #aabbcc');
  });

  it('are what useSwatches gives, the same object while the theme stays', () => {
    const theme = hostTheme('#123456', '#654321', 'Mine');
    seen.length = 0;
    const { rerender } = render(
      <SwatchThemeContext.Provider value={theme}>
        <Probe />
      </SwatchThemeContext.Provider>
    );
    rerender(
      <SwatchThemeContext.Provider value={theme}>
        <Probe />
      </SwatchThemeContext.Provider>
    );
    expect(seen[0]).toBe(seen[1]);
    expect((seen[0] as ReturnType<typeof swatchesOf>).rose.name).toBe('Mine');
  });
});
