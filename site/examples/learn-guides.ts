import type { ExampleEntry } from './index';
import { MermaidRoundTrip } from './mermaid-round-trip';
import ShowADiagram from './show-a-diagram/src/App';
import { Order } from './smallest-document/app/order';

/** The examples of the Learn path, the pages for assistants and the docs
 *  home, by the name each page gives `<Example>`. Each part of the docs
 *  keeps its entries in a file of its own, which `index.ts` spreads in, so
 *  work on one part edits no shared file. */
export const LEARN_GUIDE_EXAMPLES: Record<string, ExampleEntry> = {
  'show-a-diagram': {
    title: 'An order flow on a page',
    host: 'vite',
    component: ShowADiagram,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/main.tsx', tag: 'add' },
      'index.html',
      { path: 'vite.config.ts', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'Hold Ctrl and scroll over the diagram to zoom in. Then drag it to move around.',
  },
  'show-a-diagram-tanstack': {
    title: 'The order flow in TanStack Start',
    host: 'tanstack',
    in: 'show-a-diagram',
    folder: true,
    files: [
      { path: 'src/routes/__root.tsx', tag: 'add' },
      { path: 'src/routes/index.tsx', tag: 'changed' },
    ],
    runs: 'on your server, then in the browser',
  },
  'edit-tanstack': {
    title: 'The editor at an address of its own',
    host: 'tanstack',
    in: 'edit',
    folder: true,
    files: [{ path: 'src/routes/edit.tsx', tag: 'new' }],
    runs: 'on your server, then in the browser',
  },
  'draw-on-the-server-tanstack': {
    title: 'The release flow drawn on your server',
    host: 'tanstack',
    in: 'draw-on-the-server',
    folder: true,
    files: [
      { path: 'src/routes/release.tsx', tag: 'new' },
      { path: 'src/routes/api/release.ts', tag: 'new' },
    ],
    runs: 'on your server, then in the browser',
  },
  'show-a-diagram-next': {
    title: 'The order flow in Next.js',
    host: 'next',
    in: 'show-a-diagram',
    folder: true,
    files: [
      { path: 'src/app/page.tsx', tag: 'changed' },
      { path: 'src/app/layout.tsx', tag: 'add' },
    ],
    runs: 'on your server, then in the browser',
  },
  'save-to-your-server': {
    title: 'The editor, saving to your server',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/order-editor.tsx', tag: 'changed' },
      { path: 'vite.config.ts', tag: 'add' },
      'src/order-flow.json',
    ],
    runs: 'in the browser, saving to your server',
    try: 'Press Add and watch the word beside Redo change from Saving to Saved. On this page the save is answered by the page itself, so a reload starts over. In your app it reaches your server.',
  },
  'save-to-your-server-server': {
    title: 'The end that stores the diagram',
    host: 'server',
    in: 'save-to-your-server',
    folder: true,
    files: [
      { path: 'server/diagram.ts', tag: 'new' },
      { path: 'server/diagram-store.ts', standIn: 'your database' },
    ],
    runs: 'on your server',
  },
  'save-to-your-server-next': {
    title: 'The saving editor in Next.js',
    host: 'next',
    in: 'save-to-your-server',
    folder: true,
    files: [
      { path: 'src/app/page.tsx', tag: 'changed' },
      { path: 'src/app/api/diagram/route.ts', tag: 'new' },
    ],
    runs: 'on your server, then in the browser',
  },
  'use-a-document': {
    title: 'The order flow from a document, with a click',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/order-flow.tsx', tag: 'new' },
      { path: 'src/order-flow.json', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click a stage. The line under the diagram names it.',
  },
  edit: {
    title: 'An editor with three buttons',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/order-editor.tsx', tag: 'new' },
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Add. A new stage appears. Drag it somewhere, then press Undo twice.',
  },
  export: {
    title: 'The editor with SVG and PNG buttons',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/download-buttons.tsx', tag: 'new' },
      { path: 'src/order-editor.tsx', tag: 'add' },
      'src/App.tsx',
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Add, then PNG. Your browser downloads order-flow.png with the new stage in it.',
  },
  'export-server': {
    title: 'A PNG of the saved diagram, drawn by your server',
    host: 'server',
    in: 'export',
    folder: true,
    files: [
      { path: 'server/diagram-png.ts', tag: 'new' },
      { path: 'server/diagram-store.ts', standIn: 'your database' },
    ],
    runs: 'on your server',
  },
  'export-next': {
    title: 'The PNG route in Next.js',
    host: 'next',
    in: 'export',
    folder: true,
    files: [
      { path: 'src/app/api/diagram/png/route.ts', tag: 'new' },
      { path: 'next.config.ts', tag: 'add' },
    ],
    runs: 'on your server',
  },
  'drawing-steps': {
    title: 'Text, then a document, then a picture',
    live: true,
    files: ['drawing-steps.tsx'],
    runs: 'in the browser',
    try: 'Change Order placed to Paid in the text. The document and the picture follow as you type.',
  },
  'smallest-document': {
    title: 'The smallest useful document',
    component: Order,
    folder: true,
    files: ['app/order.tsx', 'app/order.json'],
    runs: 'on your server, then in the browser',
    try: 'Hold Ctrl and scroll over the diagram to zoom in, then drag it. Press Tab to reach a node.',
  },
  'who-holds-the-document': {
    title: 'A page that holds the document it edits',
    live: true,
    files: ['who-holds-the-document.tsx'],
    runs: 'in the browser',
    try: 'Press Add. The line under the canvas counts one more node, because the page holds the document.',
  },
  'newer-document': {
    title: 'A document from a newer release',
    live: true,
    files: ['newer-document.tsx'],
    runs: 'in the browser',
    try: 'Change "hexagram" to "diamond" in the document. Its note goes and the shape is drawn. Then add a field of your own to a node.',
  },
  'mermaid-round-trip': {
    title: 'Mermaid read and written back',
    component: MermaidRoundTrip,
    files: ['mermaid-round-trip.tsx'],
    runs: 'when the page is built',
  },
};
