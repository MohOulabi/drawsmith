import type { ExampleEntry } from './index';
import { LooksShown } from './looks-shown';

/** The examples of the looks page, by name. Kept in a file of its own,
 *  which `index.ts` spreads in, so work on it edits no shared file. */
export const LOOKS_GUIDE_EXAMPLES: Record<string, ExampleEntry> = {
  looks: {
    title: 'Six looks for the same three diagrams',
    host: 'vite',
    component: LooksShown,
    ownCode: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/looks/look.ts', tag: 'new' },
      { path: 'src/looks/index.ts', tag: 'new' },
      { path: 'src/looks/blueprint.ts', tag: 'new' },
      { path: 'src/looks/blueprint.css', tag: 'new' },
      { path: 'src/looks/editorial.ts', tag: 'new' },
      { path: 'src/looks/editorial.css', tag: 'new' },
      { path: 'src/looks/soft.ts', tag: 'new' },
      { path: 'src/looks/soft.css', tag: 'new' },
      { path: 'src/looks/brutalist.ts', tag: 'new' },
      { path: 'src/looks/brutalist.css', tag: 'new' },
      { path: 'src/looks/transit.ts', tag: 'new' },
      { path: 'src/looks/transit.css', tag: 'new' },
      { path: 'src/looks/terminal.ts', tag: 'new' },
      { path: 'src/looks/terminal.css', tag: 'new' },
      { path: 'src/looks.css', tag: 'new' },
      { path: 'src/fonts/serif.ts', tag: 'new' },
      { path: 'src/fonts/source-serif-4-500.ts', tag: 'new' },
      { path: 'src/fonts/source-serif-4-600.ts', tag: 'new' },
      { path: 'src/diagrams/order-flow.json', tag: 'new' },
      { path: 'src/diagrams/checkout-sequence.json', tag: 'new' },
      { path: 'src/diagrams/shop-architecture.json', tag: 'new' },
      { path: 'src/main.tsx', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'Pick a look. The three diagrams are drawn again in it, and its own files are shown under them. Switch the page between light and dark at the top: four looks follow it, and Blueprint and Terminal keep their own ground.',
  },
};
