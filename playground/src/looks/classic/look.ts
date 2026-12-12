// Classic: the look Drawsmith drew in before its default became the
// design system's. The same theme values, kept here so it can be shown
// beside the new default and taken by a host that wants it: the theme
// object below, and for a page that leaves colours to CSS
// (`colors="page"`), the colour variables in look.css. Labels stay in the
// bundled Fustat, which the engine measures.
import { createTheme } from '@drawsmith/core/theme';
import type { Look } from '../types';
import css from './look.css?inline';

export const look: Look = {
  id: 'classic',
  name: 'Classic',
  intent:
    'Drawsmith as it drew before Lineweight: teal nodes on a cool grey ground, rounder corners, dashed frames and heavier lines. Kept so nothing is lost and so themes can be compared; the typeface is the bundled one.',
  theme: createTheme({
    node: {
      fontSize: 15,
      padding: 8,
      strokeWidth: 1.6,
      color: 'teal',
      radii: { rect: 6, round: 12, lifeline: 9, soft: 4, fine: 1.5 },
    },
    edge: {
      strokeWidth: 1.6,
      cornerRadius: 8,
      dash: '6 5',
      labelRadius: 5,
      arrowScale: 1,
    },
    frame: {
      fontSize: 13,
      strokeWidth: 1.6,
      radius: 12,
      dash: '7 6',
      titleInset: 12,
    },
    sequence: {
      tab: { fontSize: 13 },
      stemWidth: 1.4,
      stemDash: '4 5',
      actorStrokeWidth: 1.6,
      sectionDash: '6 4',
      labelRadius: 3,
    },
    tint: { soft: 0.2, faint: 0.07 },
    canvasPadding: 24,
    light: {
      background: '#f4f6f6',
      surface: '#ffffff',
      ink: '#14201f',
      muted: '#5c6b6a',
      edge: '#5d6c6a',
      selection: '#2563eb',
      guide: '#d6336c',
      palette: {
        teal: '#0d9488',
        indigo: '#4f5bd5',
        amber: '#bd7710',
        rose: '#c2456a',
        emerald: '#2f9e63',
        slate: '#556170',
        violet: '#7c53c9',
        sky: '#2b7fb8',
      },
    },
    dark: {
      background: '#0e1514',
      surface: '#16201f',
      ink: '#e7edec',
      muted: '#93a1a0',
      edge: '#8f9e9c',
      selection: '#7aa7ff',
      guide: '#f472a6',
      palette: {
        teal: '#2dd4bf',
        indigo: '#8b93f0',
        amber: '#e0a94a',
        rose: '#e07394',
        emerald: '#5bc98a',
        slate: '#93a1b0',
        violet: '#b79cf0',
        sky: '#6cb6e0',
      },
    },
  }),
  css,
};
