import type { DiagramDoc } from '@drawsmith/core';
import { createTheme, type Theme } from '@drawsmith/core/theme';
import { Diagram } from '@drawsmith/react';

// White lines on a deep blue ground: thinner strokes, square corners,
// dashed lines. Every colour reads on its ground at 4.5 to 1.
export const blueprint: Theme = createTheme({
  node: { strokeWidth: 1.2, radii: { rect: 0, soft: 0, fine: 0 } },
  edge: { strokeWidth: 1.2, dash: '6 4' },
  frame: { strokeWidth: 1.2, dash: '2 4' },
  light: {
    background: '#14324f',
    surface: '#183a5b',
    ink: '#f2f7fc',
    muted: '#c3d4e4',
    edge: '#c9daea',
    palette: {
      slate: '#c9daea',
      sky: '#9cc8f0',
      indigo: '#c4cbff',
      amber: '#f2c879',
      emerald: '#9fdcb2',
      violet: '#e1b8f0',
      teal: '#93dcd6',
      rose: '#f4b0bc',
    },
  },
});

export function Drawn({ doc }: { doc: DiagramDoc }) {
  return <Diagram doc={doc} theme={blueprint} colors='light' />;
}
