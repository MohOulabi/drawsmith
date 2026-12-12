import {
  createTheme,
  type Theme,
  type ThemeColors,
  type ThemeOverrides,
} from '@drawsmith/core/theme';
import type { Words } from './cards';

/*
 * The four looks. Each is one theme made with `createTheme`, and nothing
 * else changes between them: the documents are the same, and the page's
 * own panels read their colours from the theme they are shown with.
 *
 * The documents name colours by role through palette keys, the same keys
 * in every look: `slate` for the hairline every box is drawn in, `emerald`
 * for the accent, `teal` for the accent's fill and `sky` for quiet words.
 * Each look gives those keys its own colours, and names them for the
 * editor's colour picker.
 */

/** What every look shares: words in the monospace font, small boxes,
 *  thin lines, small heads. */
const BASE: ThemeOverrides = {
  /* Every box, line label and frame title is set in `mono` unless the
     document names another font. */
  font: 'mono',
  /* The monospace stack falls back to the bundled family, so Arabic words
     in a box are drawn in Fustat, the face they are measured in, and not
     in whatever monospace face the system has. */
  fonts: {
    mono: "'Cascadia Mono', Fustat, 'Inter Arabic', ui-monospace, monospace",
  },
  node: {
    fontSize: 10.5,
    fontWeight: 400,
    lineHeight: 1.25,
    padding: 5,
    maxLabelWidth: 110,
    strokeWidth: 1,
    color: 'slate',
    radii: { rect: 3, round: 6, lifeline: 2, soft: 1.5, fine: 0.75 },
  },
  edge: {
    fontSize: 9,
    fontWeight: 400,
    strokeWidth: 1,
    cornerRadius: 5,
    dash: '3 3',
    labelPadX: 3,
    labelPadY: 1,
    arrowScale: 0.55,
    maxLabelWidth: 110,
  },
  frame: {
    fontSize: 13,
    fontWeight: 600,
    strokeWidth: 1,
    radius: 12,
    dash: '',
    titleInset: 14,
    color: 'slate',
  },
  tint: { soft: 0.06, faint: 0.02 },
  canvasPadding: 10,
  paletteNames: {
    slate: 'Line',
    emerald: 'Accent',
    teal: 'Accent fill',
    sky: 'Quiet',
  },
};

/** One look's colours, the same in light and dark: a look is a look, so
 *  a page in either mode draws it the same. */
function look(colors: ThemeColors, overrides: ThemeOverrides = {}): Theme {
  return createTheme(
    { ...overrides, light: colors, dark: colors },
    createTheme(BASE)
  );
}

/** Deep navy, hairlines in grey blue, the accent in mint. */
export const NIGHT: Theme = look({
  background: '#0b1424',
  surface: '#0b1424',
  ink: '#d8e3f0',
  muted: '#8899b2',
  edge: '#5f7392',
  selection: '#6ee7b7',
  guide: '#6ee7b7',
  palette: {
    slate: '#56698a',
    rose: '#f2919a',
    amber: '#e8c27f',
    emerald: '#6ee7b7',
    teal: '#0f3a30',
    sky: '#8395af',
    indigo: '#93a9d8',
    violet: '#c7a8e6',
  },
});

/** A light blueprint: pale paper, lines and words in drafting blue. */
export const BLUEPRINT: Theme = look(
  {
    background: '#f2f6fb',
    surface: '#f7fafd',
    ink: '#143c69',
    muted: '#4d6c91',
    edge: '#7392b8',
    selection: '#d9480f',
    guide: '#d9480f',
    palette: {
      slate: '#7d9bc0',
      rose: '#b23b4c',
      amber: '#9a6514',
      emerald: '#1b5cab',
      teal: '#dde9f8',
      sky: '#5a79a0',
      indigo: '#2c4a7a',
      violet: '#6a4b98',
    },
  },
  { node: { radii: { round: 1.5, rect: 1 } }, frame: { radius: 2 } }
);

/** Warm paper: brown ink, the accent in terracotta. */
export const PAPER: Theme = look(
  {
    background: '#f6f0e4',
    surface: '#f9f4eb',
    ink: '#3b2f23',
    muted: '#6c5b48',
    edge: '#9e8970',
    selection: '#b4532a',
    guide: '#b4532a',
    palette: {
      slate: '#a8927a',
      rose: '#a43d3d',
      amber: '#8f6420',
      emerald: '#b0502a',
      teal: '#f4dccb',
      sky: '#82705b',
      indigo: '#4b4a6b',
      violet: '#74506e',
    },
  },
  {
    node: { radii: { round: 3, rect: 2 }, strokeWidth: 1.1 },
    edge: { strokeWidth: 1.1, cornerRadius: 3 },
    frame: { radius: 4 },
  }
);

/** High contrast: white on black, the accent in yellow, heavier lines. */
export const CONTRAST: Theme = look(
  {
    background: '#000000',
    surface: '#000000',
    ink: '#ffffff',
    muted: '#e8e8e8',
    edge: '#ffffff',
    selection: '#ffd400',
    guide: '#ffd400',
    palette: {
      slate: '#ffffff',
      rose: '#ff8a8a',
      amber: '#ffcf66',
      emerald: '#ffd400',
      teal: '#2e2700',
      sky: '#dcdcdc',
      indigo: '#a8c0ff',
      violet: '#e0b0ff',
    },
  },
  {
    node: { strokeWidth: 1.5, radii: { round: 9, rect: 4 } },
    edge: { strokeWidth: 1.4, arrowScale: 0.7, dash: '4 3' },
    frame: { strokeWidth: 1.5 },
    tint: { soft: 0, faint: 0 },
  }
);

/** The looks a switch offers, in order. */
export const LOOKS = [
  { id: 'night', name: { en: 'Night', ar: 'ليلي' }, theme: NIGHT },
  {
    id: 'blueprint',
    name: { en: 'Blueprint', ar: 'مخطط أزرق' },
    theme: BLUEPRINT,
  },
  { id: 'paper', name: { en: 'Paper', ar: 'ورقي' }, theme: PAPER },
  {
    id: 'contrast',
    name: { en: 'High contrast', ar: 'تباين عالٍ' },
    theme: CONTRAST,
  },
] as const satisfies readonly {
  id: string;
  name: Words;
  theme: Theme;
}[];

/** A look's name. */
export type LookId = (typeof LOOKS)[number]['id'];

/** The look an address asks for, the first one otherwise. */
export function lookOf(id: string | null): (typeof LOOKS)[number] {
  return LOOKS.find(l => l.id === id) ?? LOOKS[0];
}

/** How light a hex colour looks, from 0 for black to 255 for white. */
export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => Number.parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** Whether a theme's ground is dark, so the page's own parts round it
 *  take the dark mode. Read from the theme, so nothing else says it. */
export function isDark(theme: Theme): boolean {
  return luminance(theme.dark.background) < 128;
}
