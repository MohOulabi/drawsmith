import { FallbackFontShown } from './fallback-font-shown';
import type { ExampleEntry } from './index';
import { PngOnYourServerShown } from './png-on-your-server-shown';

/** The examples of the guides on files and pictures, by the name each
 *  page gives `<Example>`. */
export const FILES_GUIDE_EXAMPLES: Record<string, ExampleEntry> = {
  'open-and-save': {
    title: 'Open a diagram file and save it in another format',
    live: true,
    folder: true,
    files: [
      { path: 'app/files/file-converter.tsx', tag: 'new' },
      { path: 'app/files/read-diagram.ts', tag: 'new' },
      { path: 'app/files/write-diagram.ts', tag: 'new' },
      { path: 'app/files/page.tsx', tag: 'new' },
      { path: 'app/files/samples.ts', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Mermaid, PlantUML or draw.io, or pick a file of your own. The diagram is drawn with what could not be carried listed under it. Then open Show the text under a format, edit the text in the box and press Open, or press a Download button.',
  },
  'export-choices': {
    title: 'An export panel with size, colours, ground and the selection',
    live: true,
    folder: true,
    files: [
      { path: 'app/export/export-panel.tsx', tag: 'new' },
      { path: 'app/export/picture-editor.tsx', tag: 'new' },
      { path: 'app/export/page.tsx', tag: 'new' },
      'app/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Choose 3x, Dark and None, and press Download PNG. The PNG is shown under the buttons. Then click a stage, Shift and click another, tick Only the selection, and press it again.',
  },
  'pdf-export': {
    title: 'A Download PDF button and the route that makes the PDF',
    live: true,
    folder: true,
    files: [
      { path: 'app/pdf/pdf-button.tsx', tag: 'new' },
      { path: 'app/api/diagram/pdf/route.ts', tag: 'new' },
      { path: 'app/pdf/page.tsx', tag: 'new' },
      { path: 'app/pdf/order-flow.ts', tag: 'new' },
      { path: 'app/api/diagram/pages/route.ts', tag: 'new' },
      { path: 'app/pdf/shop-pages.ts', tag: 'new' },
    ],
    runs: 'on your server, with the button in the browser',
    try: 'Pick a paper and press Download PDF. On this page the PDFs are ones the route made, answered by the page itself. In your app the button reaches your route.',
  },
  'fallback-font': {
    title: 'A PNG with Japanese labels, before and after a fallback font',
    component: FallbackFontShown,
    folder: true,
    files: [
      { path: 'lib/shipping-png.ts', tag: 'new' },
      { path: 'lib/shipping-flow.ts', tag: 'new' },
    ],
    runs: 'on your server',
    try: 'Compare the two pictures. Both were drawn by these functions when this page was built. The first has an empty box for each Japanese letter and a glyph-missing warning. The second draws them from the font added.',
  },
  'png-on-your-server': {
    title: 'A PNG route with Japanese labels, and the same PNG in a worker',
    component: PngOnYourServerShown,
    folder: true,
    files: [
      { path: 'app/api/shipping/png/route.ts', tag: 'new' },
      { path: 'lib/shipping-flow.ts', tag: 'new' },
      { path: 'next.config.ts', tag: 'add' },
      { path: 'worker/png-worker.ts', tag: 'new' },
      { path: 'lib/png-in-a-worker.ts', tag: 'new' },
    ],
    runs: 'on your server, or in a worker',
    try: 'Press each address to see what the route answers, and Download to save it. These pictures were drawn by the route itself when this page was built.',
  },
};
