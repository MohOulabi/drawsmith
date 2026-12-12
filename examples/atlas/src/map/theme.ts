/*
 * The map's look, as one theme: the sizes layout reads, the colours of
 * both modes (so an exported picture carries them with no stylesheet),
 * and how each live state looks as a mark.
 *
 * The palette keys keep their names, but the map gives them its own jobs:
 * `slate` is the quiet grey of outlines and second lines, `indigo` the one
 * accent, and `emerald`, `amber` and `rose` the three states. Every one of
 * them reads at 4.5 to 1 or better on the ground of its mode.
 */

import { createTheme, type Theme } from '@drawsmith/core/theme';

export const LIGHT = {
  background: '#f1f0eb',
  surface: '#fbfaf7',
  ink: '#15171a',
  muted: '#585d65',
  edge: '#8a9098',
  accent: '#2a40c8',
  ok: '#1c7246',
  warn: '#8f5400',
  down: '#bd1f2a',
  slate: '#62676f',
} as const;

export const DARK = {
  background: '#0c0e10',
  surface: '#14171a',
  ink: '#e9e7e0',
  muted: '#9ba1a9',
  edge: '#5c636b',
  accent: '#93a2ff',
  ok: '#4cc48b',
  warn: '#e6a73c',
  down: '#ff7a74',
  slate: '#8d949c',
} as const;

/** A faded grey that reads as "out of the picture" on either ground. */
const FADED = '#8e949b33';
const FADED_TEXT = '#8e949b80';

export const MAP_THEME: Theme = createTheme({
  font: 'sans',
  node: {
    fontSize: 13.5,
    fontWeight: 500,
    lineHeight: 1.32,
    padding: 8,
    strokeWidth: 1,
    iconSize: 18,
    iconGap: 9,
    color: 'slate',
  },
  edge: {
    strokeWidth: 1.2,
    cornerRadius: 9,
    arrowScale: 0.72,
  },
  frame: {
    fontSize: 11.5,
    fontWeight: 600,
    strokeWidth: 1,
    radius: 8,
    titleInset: 12,
    padding: 18,
    color: 'slate',
  },
  tint: { soft: 0.05, faint: 0.025 },
  canvasPadding: 28,
  light: {
    background: LIGHT.background,
    surface: LIGHT.surface,
    ink: LIGHT.ink,
    muted: LIGHT.muted,
    edge: LIGHT.edge,
    selection: LIGHT.accent,
    guide: LIGHT.accent,
    palette: {
      slate: LIGHT.slate,
      indigo: LIGHT.accent,
      emerald: LIGHT.ok,
      amber: LIGHT.warn,
      rose: LIGHT.down,
      sky: LIGHT.accent,
    },
  },
  dark: {
    background: DARK.background,
    surface: DARK.surface,
    ink: DARK.ink,
    muted: DARK.muted,
    edge: DARK.edge,
    selection: DARK.accent,
    guide: DARK.accent,
    palette: {
      slate: DARK.slate,
      indigo: DARK.accent,
      emerald: DARK.ok,
      amber: DARK.warn,
      rose: DARK.down,
      sky: DARK.accent,
    },
  },
  /* Later words win where one element holds several: a picked card shows
     the accent over its status, and anything faded stays faded. */
  marks: {
    degraded: { color: 'amber', strokeWidth: 1.6 },
    down: { color: 'rose', strokeWidth: 2.2 },
    strained: { color: 'amber' },
    failing: { color: 'rose' },
    picked: { color: 'indigo', strokeWidth: 2.4 },
    dim: { color: FADED, textColor: FADED_TEXT },
  },
});
