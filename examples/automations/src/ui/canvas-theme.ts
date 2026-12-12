// The canvas's theme: the app's ground and lines in both modes, and the
// run's marks in its status colours. The palette keys the marks name are
// set per mode, so one mark reads in light and in dark.

import { createTheme } from '@drawsmith/core/theme';
import { RUN_MARKS } from '@drawsmith/workflow/run';

const STACK =
  "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export const CANVAS_THEME = createTheme({
  fonts: { sans: STACK },
  edge: { strokeWidth: 1.5, cornerRadius: 12, arrowScale: 0.9 },
  light: {
    background: '#eef0f3',
    surface: '#ffffff',
    ink: '#14161b',
    muted: '#5d6470',
    edge: '#9aa1ad',
    selection: '#5b45e0',
    guide: '#5b45e0',
    palette: {
      violet: '#5b45e0',
      sky: '#1d64d8',
      emerald: '#12805a',
      rose: '#c8322c',
      amber: '#a35f00',
      slate: '#5d6470',
    },
  },
  dark: {
    background: '#0f1216',
    surface: '#171a20',
    ink: '#e9ebef',
    muted: '#98a1ae',
    edge: '#4a515d',
    selection: '#a898ff',
    guide: '#a898ff',
    palette: {
      violet: '#a898ff',
      sky: '#7fb0ff',
      emerald: '#5fd09c',
      rose: '#ff8c84',
      amber: '#f0b452',
      slate: '#98a1ae',
    },
  },
  marks: {
    running: { ...RUN_MARKS.running, color: 'sky' },
    held: { ...RUN_MARKS.held, color: 'amber' },
    done: { ...RUN_MARKS.done, color: 'emerald' },
    failed: { ...RUN_MARKS.failed, color: 'rose' },
    flowing: { ...RUN_MARKS.flowing, color: 'violet' },
    passed: { strokeWidth: 2, color: 'violet' },
  },
});
