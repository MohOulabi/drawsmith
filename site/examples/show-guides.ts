import { DrawOnTheServerShown } from './draw-on-the-server-shown';
import type { ExampleEntry } from './index';
import KeyboardAndScreenReaders from './keyboard-and-screen-readers/src/App';
import LiveStatus from './live-status/src/App';
import { MarkdownInNextShown } from './markdown-in-next-shown';
import ShowInReact from './show-in-react/src/App';

/** The examples of the guides on showing diagrams, by the name each page
 *  gives `<Example>`. Each part of the docs keeps its entries in a file of
 *  its own, which `index.ts` spreads in, so work on one part edits no
 *  shared file. */
export const SHOW_GUIDE_EXAMPLES: Record<string, ExampleEntry> = {
  'show-in-react': {
    title: 'The order flow, sized, coloured and clickable',
    host: 'vite',
    component: ShowInReact,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/order-flow.tsx', tag: 'new' },
      { path: 'src/order-flow.json', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click a stage, then a line. The words under the diagram say what you picked.',
  },
  'draw-on-the-server': {
    title: 'A release flow drawn on your server',
    component: DrawOnTheServerShown,
    folder: true,
    files: [
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'app/release/page.tsx', tag: 'new' },
      { path: 'app/release/release-flow.tsx', tag: 'new' },
      { path: 'app/api/release/route.ts', tag: 'new' },
      { path: 'lib/release-flow.ts', tag: 'new' },
    ],
    runs: 'on your server, then in the browser',
    try: 'Both pictures were drawn when this page was built. Click a step in the second one.',
  },
  'draw-model-output': {
    title: 'A reply drawn as it arrives',
    live: true,
    folder: true,
    files: [
      { path: 'app/diagram-reply.tsx', tag: 'new' },
      { path: 'app/api/reply/route.ts', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'lib/model-reply.ts', standIn: 'your model call' },
    ],
    runs: 'in the browser, with the reply from your server',
    try: 'Press the button. The flow grows as the reply arrives, and under it you see the one line it could not keep. Choose Keep what grew and ask again: nothing moves at the end, and Tidy the layout lays it out afresh. Slow reply shows the line still being written held back. Those three buttons are this page’s own, and the reply is answered by the page itself.',
  },
  'from-your-data': {
    title: 'Services from your API, drawn twice',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/service-maps.tsx', tag: 'new' },
      { path: 'src/to-diagram.ts', tag: 'new' },
      { path: 'src/services-api.ts', standIn: 'your API' },
    ],
    runs: 'in the browser',
    try: 'The first map is laid out by the library. The second keeps the places you saved, and Ledger, which had none, is placed beside its neighbour.',
  },
  'from-your-data-next': {
    title: 'The services read on your server in Next.js',
    host: 'next',
    in: 'from-your-data',
    folder: true,
    files: [{ path: 'src/app/services/page.tsx', tag: 'new' }],
    runs: 'on your server, then in the browser',
  },
  'markdown-in-next': {
    title: 'A Mermaid fence in a Markdown page',
    component: MarkdownInNextShown,
    host: 'vite',
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/guide.mdx', tag: 'new' },
      { path: 'vite.config.ts', tag: 'add' },
    ],
    runs: 'when your app is built',
    try: 'This is what the page holds once built: a still picture with no script of its own, so there is nothing to click here, as on your built page.',
  },
  'markdown-in-next-next': {
    title: 'The same Markdown page in Next.js',
    host: 'next',
    in: 'markdown-in-next',
    folder: true,
    files: [
      { path: 'next.config.ts', tag: 'add' },
      { path: 'mdx-components.tsx', tag: 'new' },
      { path: 'src/app/guide/page.tsx', tag: 'new' },
    ],
    runs: 'when your app is built',
  },
  'cards-in-nodes': {
    title: 'Services drawn as cards',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/service-map.tsx', tag: 'new' },
      { path: 'src/service-map.css', tag: 'new' },
      { path: 'src/services.json', tag: 'new' },
      { path: 'src/main.tsx', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'Press Restart on the Stock card. It counts as a press on the button, not on the diagram.',
  },
  'live-status': {
    title: 'A deploy shown as it runs',
    host: 'vite',
    component: LiveStatus,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/deploy-status.tsx', tag: 'new' },
      { path: 'src/lib/deploy-events.ts', standIn: "your server's events" },
    ],
    runs: 'in the browser',
    try: 'Press Start a deploy. Each step turns blue while it runs, then green, and the migration fails in red.',
  },
  'large-service-map': {
    title: 'Two thousand services',
    host: 'vite',
    live: true,
    folder: true,
    heavy: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/service-map.tsx', tag: 'new' },
      { path: 'src/lib/service-map.ts', standIn: 'your data' },
    ],
    runs: 'in the browser',
    try: 'Press the three buttons, or zoom with a pinch or Ctrl and the wheel. Watch how many nodes are in the page, and what is drawn, at each zoom.',
  },
  'large-service-map-next': {
    title: 'The map read on your server in Next.js',
    host: 'next',
    in: 'large-service-map',
    folder: true,
    files: [{ path: 'src/app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
  },
  'keyboard-and-screen-readers': {
    title: 'Signing in, for every reader',
    host: 'vite',
    component: KeyboardAndScreenReaders,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/sign-in-flow.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Tab to reach the diagram, then Down and Right to walk it, and Enter on a stage. Open What a screen reader hears.',
  },
  'read-on-a-phone': {
    title: 'A wide release flow that reads on a phone',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/release-flow.tsx', tag: 'new' },
      { path: 'src/release-flow.json', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Both frames are as wide as a phone. On the left the flow is fitted whole and its words are too small to read. On the right it opens with its labels at 12 pixels, from its first stage: drag it, or swipe, to reach the rest. Press Show it all, then Back to the start.',
  },
};
