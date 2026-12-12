import type { DiagramDoc } from '@drawsmith/core';
import { createTheme, type Theme } from '@drawsmith/core/theme';
import { Diagram } from '@drawsmith/react';

// The engine's look before Lineweight: teal, rounder corners and heavier
// lines.
export const classic: Theme = createTheme({
  node: {
    fontSize: 15,
    strokeWidth: 1.6,
    color: 'teal',
    radii: { rect: 6, round: 12, soft: 4 },
  },
  edge: { strokeWidth: 1.6, cornerRadius: 8 },
  frame: { strokeWidth: 1.6, radius: 12, dash: '7 6' },
  light: {
    background: '#f4f6f6',
    surface: '#ffffff',
    ink: '#14201f',
    muted: '#5c6b6a',
    edge: '#5d6c6a',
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
});

export function Drawn({ doc }: { doc: DiagramDoc }) {
  return <Diagram doc={doc} theme={classic} colors='light' />;
}
