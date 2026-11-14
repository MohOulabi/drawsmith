import type { ComponentType } from 'react';
import { ServerDrawn } from './server-diagram';
import { NoScript } from './static-diagram';

/** A live example: what runs on the page, and the files shown beside it.
 *  `files` are paths under `site/examples`; the first is the component's
 *  own file. `doc` is a Drawsmith document the component draws: it is
 *  shown first, then the same diagram as Mermaid, written by `toMermaid`
 *  when the site is built. */
export interface ExampleEntry {
  title: string;
  /** A Server Component, drawn when the page is built. */
  component?: ComponentType;
  /** Runs in the browser: `LiveExample` loads it by the entry's name. */
  live?: boolean;
  files: string[];
  doc?: string;
  /** Where its code runs, for the head of the example. */
  runs: string;
}

/** Every live example, by the name an MDX page gives `<Example>`. */
export const EXAMPLES: Record<string, ExampleEntry> = {
  'first-diagram': {
    title: 'A flowchart from Mermaid',
    live: true,
    files: ['first-diagram.tsx'],
    runs: 'in the browser',
  },
  'arriving-text': {
    title: 'A reply as it arrives',
    live: true,
    files: ['arriving-text.tsx'],
    runs: 'in the browser',
  },
  'themed-diagram': {
    title: 'A look from CSS variables',
    live: true,
    files: ['themed-diagram.tsx'],
    runs: 'in the browser',
  },
  'document-diagram': {
    title: 'A diagram from a document',
    live: true,
    files: ['document-diagram.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
  'server-diagram': {
    title: 'Drawn on the server',
    component: ServerDrawn,
    files: ['server-diagram.tsx'],
    runs: 'when the page is built',
  },
  'static-diagram': {
    title: 'Markup with no script',
    component: NoScript,
    files: ['static-diagram.tsx'],
    runs: 'when the page is built',
  },
  'own-controls': {
    title: 'An editor with controls of your own',
    live: true,
    files: ['own-controls.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
  'connection-rule': {
    title: 'Connections a rule allows',
    live: true,
    files: ['connection-rule.tsx'],
    runs: 'in the browser',
  },
  'walk-the-drawing': {
    title: 'A drawing walked step by step',
    live: true,
    files: ['walk-the-drawing.tsx'],
    doc: 'release.drawsmith.json',
    runs: 'in the browser',
  },
  'whole-editor': {
    title: 'The ready-made editor',
    live: true,
    files: ['whole-editor.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
};
