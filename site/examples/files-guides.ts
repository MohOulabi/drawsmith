import {
  LimitsPdfShown,
  LimitsPngShown,
  LimitsSvgShown,
  LimitsTextShown,
} from './export-limits-shown';
import { FallbackFontShown } from './fallback-font-shown';
import type { ExampleEntry } from './index';
import { KeptLooks } from './kept-looks';
import { PngOnYourServerShown } from './png-on-your-server-shown';

/** The examples of the guides on files, pictures and style, by the name
 *  each page gives `<Example>`. Each part of the docs keeps its entries in
 *  a file of its own, which `index.ts` spreads in, so work on one part
 *  edits no shared file. */
export const FILES_GUIDE_EXAMPLES: Record<string, ExampleEntry> = {
  'kept-looks': {
    title: 'A card of your own, in a picture',
    component: KeptLooks,
    files: ['kept-looks.tsx'],
    runs: 'when the page is built',
  },
  icons: {
    title: 'Icons on the order flow, and in the editor',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'add' },
      { path: 'src/icons.ts', tag: 'new' },
      { path: 'src/order-flow.json', tag: 'changed' },
      { path: 'src/order-flow.tsx', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'Choose The ready-made editor. Select Pay now?, which has no icon, and open the inspector with the button at the right end of the bar. Open its Icon field: Acme holds the two icons of your own, beside the sixty built in. Choose the till and Pay now? draws it.',
  },
  'custom-shapes': {
    title: 'A gate shape on the order flow, and on the rail',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'add' },
      { path: 'src/shapes.ts', tag: 'new' },
      { path: 'src/order-flow.json', tag: 'changed' },
      { path: 'src/order-flow.tsx', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'Choose The ready-made editor. Press the three dots at the foot of the shapes on the rail: Gate is under Your shapes. Press it, then press the canvas. The button at the right end of the bar opens the inspector, which says Node · Gate.',
  },
  rtl: {
    title: 'The order flow in Arabic, and the editor reading from the right',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/order-flow.tsx', tag: 'changed' },
      { path: 'src/order-flow.json', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'Choose The ready-made editor. The rail is on the right and every word is in Arabic. The button at the left end of the bar opens the inspector, on the left, and the last button of the rail opens the lists. Select السلة and press the left arrow key: it moves left, and the history in the lists says نقل السلة.',
  },
  theme: {
    title: 'Two brands, light and dark, on the same diagrams',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/brand.css', tag: 'new' },
      { path: 'src/brand-theme.ts', tag: 'new' },
      { path: 'src/main.tsx', tag: 'add' },
      {
        path: 'src/mode-buttons.tsx',
        standIn: "your app's light and dark switch",
      },
    ],
    runs: 'in the browser',
    try: "Press Clay, then Harbour. The same two diagrams change colour. Press Dark: this whole site turns dark, as your app does, and the diagrams take the brand's dark colours. The refund diagram keeps its square corners and heavy lines in every brand.",
  },

  fonts: {
    title: 'The editor and its pictures in your own font',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/brand-fonts.ts', tag: 'new' },
      { path: 'src/fonts/source-serif-4-500.ts', tag: 'new' },
      { path: 'src/fonts/source-serif-4-600.ts', tag: 'new' },
      { path: 'src/main.tsx', tag: 'add' },
      { path: 'src/order-editor.tsx', tag: 'add' },
      { path: 'src/download-buttons.tsx', tag: 'add' },
      'src/App.tsx',
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'The labels are in Source Serif 4. Press Add and type a long name into the new stage: its box grows to fit the words. Then press PNG. The picture is in the same font.',
  },
  'fonts-server': {
    title: 'The PNG your server draws, in the same font',
    host: 'server',
    in: 'fonts',
    folder: true,
    files: [
      { path: 'server/diagram-png.ts', tag: 'add' },
      { path: 'server/diagram-store.ts', standIn: 'your database' },
    ],
    runs: 'on your server',
  },
  'fonts-next': {
    title: 'The font in Next.js',
    host: 'next',
    in: 'fonts',
    folder: true,
    files: [
      { path: 'src/app/layout.tsx', tag: 'add' },
      { path: 'src/app/api/diagram/png/route.ts', tag: 'new' },
    ],
    runs: 'on your server, then in the browser',
  },
  'mono-font-set': {
    title: 'Service names in the ready-made monospace set',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/services.json', tag: 'new' },
      { path: 'src/main.tsx', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'The four services are in Cascadia Mono, the Arabic notice too, and each box fits its words. Checkout page and the line label stay in Fustat.',
  },

  'rich-text-editor': {
    title: 'Labels in several looks, edited in the ready-made editor',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/order-flow.json', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'Double-click Card payment and select the word payment. Press B in the bar above it, then the link button, type an address and press Enter. Press Enter again to save.',
  },
  'open-and-save': {
    title: 'Open a diagram file and save it in another format',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/file-converter.tsx', tag: 'new' },
      { path: 'src/read-diagram.ts', tag: 'new' },
      { path: 'src/write-diagram.ts', tag: 'new' },
      { path: 'src/samples.ts', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Mermaid, PlantUML or draw.io, or pick a file of your own. The diagram is drawn with what could not be carried listed under it. Then open Show the text under a format, edit the text in the box and press Open, or press a Download button.',
  },
  'export-choices': {
    title: 'An export panel with size, colours, ground and the selection',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/export-panel.tsx', tag: 'new' },
      { path: 'src/picture-editor.tsx', tag: 'new' },
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Choose 3x, Dark and None, and press Download PNG. The PNG is shown under the buttons. Then click a stage, Shift and click another, tick Only the selection, and press it again.',
  },

  'pdf-export': {
    title: 'A Download PDF button that makes the PDF in the page',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/pdf-button.tsx', tag: 'new' },
      { path: 'src/papers.ts', tag: 'new' },
      { path: 'src/order-flow.ts', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Pick a paper and press Download PDF. The PDF is made in this page, with nothing sent anywhere, and the line beside the button says its size.',
  },
  'pdf-export-server': {
    title: 'The same PDFs made on your server',
    host: 'server',
    in: 'pdf-export',
    folder: true,
    files: [
      { path: 'server/diagram-pdf.ts', tag: 'new' },
      { path: 'server/shop-pdf.ts', tag: 'new' },
      { path: 'server/shop-pages.ts', tag: 'new' },
    ],
    runs: 'on your server',
  },
  'pdf-export-next': {
    title: 'The PDF button and routes in Next.js',
    host: 'next',
    in: 'pdf-export',
    folder: true,
    files: [
      { path: 'next.config.ts', tag: 'add' },
      { path: 'empty.js', tag: 'new' },
      { path: 'src/app/page.tsx', tag: 'changed' },
      { path: 'src/app/api/diagram/pdf/route.ts', tag: 'new' },
      { path: 'src/app/api/diagram/pages/route.ts', tag: 'new' },
    ],
    runs: 'on your server, then in the browser',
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
    title:
      'A PNG with Japanese labels on your server, and the same PNG in a worker',
    host: 'server',
    component: PngOnYourServerShown,
    folder: true,
    files: [
      { path: 'server/shipping-png.ts', tag: 'new' },
      { path: 'server/shipping-flow.ts', tag: 'new' },
      { path: 'worker/png-worker.ts', tag: 'new' },
      { path: 'worker/png-in-a-worker.ts', tag: 'new' },
    ],
    runs: 'on your server, or in a worker',
    try: 'Press each address to see what the function answers, and Download to save it. These pictures were drawn by the function itself when this page was built.',
  },
  'png-on-your-server-vite': {
    title: 'A page that shows the PNGs',
    host: 'vite',
    in: 'png-on-your-server',
    folder: true,
    files: [{ path: 'src/App.tsx', tag: 'changed' }],
    runs: 'in the browser',
  },
  'png-on-your-server-next': {
    title: 'The PNG route in Next.js',
    host: 'next',
    in: 'png-on-your-server',
    folder: true,
    files: [
      { path: 'src/app/api/shipping/png/route.ts', tag: 'new' },
      { path: 'next.config.ts', tag: 'add' },
    ],
    runs: 'on your server',
  },
  'limits-svg': {
    title: 'An SVG to send, and one for other tools',
    component: LimitsSvgShown,
    folder: true,
    files: [{ path: 'lib/svg-files.ts', tag: 'new' }],
    runs: 'on your server or in the browser',
    try: 'The picture is the flat SVG these functions made when this page was built, with what checkFlatSvg found in it.',
  },
  'limits-png': {
    title: 'A PNG at the largest scale that fits, and in fonts of your own',
    component: LimitsPngShown,
    folder: true,
    files: [{ path: 'lib/png-files.ts', tag: 'new' }],
    runs: 'on your server',
    try: 'The picture was asked for at 40 times its size under a limit of one million pixels, and drawn at the largest scale that fits.',
  },
  'limits-pdf': {
    title: 'A PDF at its own size, with its page links checked',
    component: LimitsPdfShown,
    folder: true,
    files: [
      { path: 'lib/pdf-files.ts', tag: 'new' },
      { path: 'next.config.ts', tag: 'add' },
    ],
    runs: 'on your server',
    try: 'Read what the two functions gave when this page was built: a page as large as a wide flow, and the link check stopping on a link to a page the file does not have.',
  },
  'limits-text': {
    title: 'Mermaid text with its document, and draw.io with stand-ins',
    component: LimitsTextShown,
    folder: true,
    files: [{ path: 'lib/text-files.ts', tag: 'new' }],
    runs: 'on your server or in the browser',
    try: 'Read the Mermaid text these functions wrote when this page was built, and the codes of what each format left out.',
  },
};
