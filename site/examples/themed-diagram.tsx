'use client';

import { Diagram } from '@drawsmith/react';
import type { CSSProperties } from 'react';

const source = `flowchart LR
  idea[Idea] --> sketch[Sketch] --> build[Build] --> ship([Ship])`;

// Colours are CSS variables, so a diagram takes a look from the page
// around it. These read the page's own pigments in light and dark alike.
const look = {
  '--drawsmith-surface': 'var(--drawsmith-sky-faint)',
  '--drawsmith-edge': 'var(--drawsmith-sky)',
  '--drawsmith-slate': 'var(--drawsmith-sky)',
} as CSSProperties;

export function ThemedDiagram() {
  return (
    <div style={look}>
      <Diagram source={source} title='From idea to ship' />
    </div>
  );
}
