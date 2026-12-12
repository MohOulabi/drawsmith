import type { ComponentType } from 'react';
import type { ExampleFile, ExampleHost } from '~/lib/example-files';
import { DescribeDoc } from './describe-doc';
import { DrawioFile } from './drawio-file';
import { EDITOR_GUIDE_EXAMPLES } from './editor-guides';
import { FILES_GUIDE_EXAMPLES } from './files-guides';
import { KIND_GUIDE_EXAMPLES } from './kind-guides';
import { KIT_GUIDE_EXAMPLES } from './kit-guides';
import { LAYOUT_GUIDE_EXAMPLES } from './layout-guides';
import { LEARN_GUIDE_EXAMPLES } from './learn-guides';
import { LOOKS_GUIDE_EXAMPLES } from './looks-guides';
import { ModelOutput } from './model-output';
import { PreparedExample } from './prepared-diagram';
import { ReadRows } from './read-rows';
import { ServerDrawn } from './server-diagram';
import { SHOW_GUIDE_EXAMPLES } from './show-guides';
import { NoScript } from './static-diagram';

/** A live example: what runs on the page, and the files shown beside it.
 *  `files` are paths under `site/examples`; the first is the component's
 *  own file, and the files they import follow. `doc` is a Drawsmith
 *  document the component draws: it is shown first, then the same diagram
 *  as Mermaid, written by `toMermaid` when the site is built.
 *
 *  An example with `folder` is the folder `site/examples/<name>/`, holding
 *  its files at the paths a reader has them at (`app/page.tsx`,
 *  `lib/diagram-store.ts`). `files` then lists every file in the folder,
 *  by that path and in the order its tabs show them, each with its tag or
 *  as a stand-in; nothing is added by following imports.
 *
 *  A folder example written as a React app made with Vite has `host:
 *  'vite'` and lists its files under `src/` with `index.html` and
 *  `vite.config.ts`. The same app's Next.js files sit in the same folder
 *  under `src/app/` and are a second entry, `<name>-next`, with `host:
 *  'next'` and `in: '<name>'`: code only, shown under In Next.js. The
 *  folder's files are those of every entry that shares it. */
export interface ExampleEntry {
  title: string;
  /** The app the files are for. Absent on examples not yet written as a
   *  Vite app, whose files keep the paths of a Next.js app. */
  host?: ExampleHost;
  /** The example whose folder holds this entry's files: its Next.js
   *  files (`host: 'next'`) or the server files it calls (`host:
   *  'server'`). Such an entry is code only: it has no `component` and no
   *  `live`. */
  in?: string;
  /** A Server Component, drawn when the page is built. */
  component?: ComponentType;
  /** True when `component` shows code of its own under what runs. A page
   *  that shows the example's code itself runs it live without. */
  ownCode?: boolean;
  /** Runs in the browser: `LiveExample` loads it by the entry's name. */
  live?: boolean;
  folder?: boolean;
  files: (string | ExampleFile)[];
  doc?: string;
  /** Where its code runs, for the head of the example. */
  runs: string;
  /** What to try and what the reader will see, shown above the result. */
  try?: string;
  /** Heavy to load or to run: it waits until the reader asks for it. */
  heavy?: boolean;
  /** A page that shows the same thing at full size, for an example the
   *  docs column holds only in part. */
  full?: { href: string; label: string };
}

/** Every live example, by the name an MDX page gives `<Example>`: the
 *  entries of each part of the docs, from its own `*-guides.ts`, then the
 *  few that several parts or none of them show. */
export const EXAMPLES: Record<string, ExampleEntry> = {
  ...LEARN_GUIDE_EXAMPLES,
  ...SHOW_GUIDE_EXAMPLES,
  ...FILES_GUIDE_EXAMPLES,
  ...EDITOR_GUIDE_EXAMPLES,
  ...KIT_GUIDE_EXAMPLES,
  ...LAYOUT_GUIDE_EXAMPLES,
  ...KIND_GUIDE_EXAMPLES,
  ...LOOKS_GUIDE_EXAMPLES,
  'first-diagram': {
    title: 'A flowchart from Mermaid',
    live: true,
    files: ['first-diagram.tsx'],
    runs: 'in the browser',
  },
  'diagram-clicks': {
    title: 'Clicks on nodes and lines',
    live: true,
    files: ['diagram-clicks.tsx'],
    runs: 'in the browser',
    try: 'Click a step, then a line. Or press Tab to reach the diagram, Down to walk the steps and Enter on one.',
  },
  'diagram-handle': {
    title: 'Buttons of your own',
    live: true,
    files: ['diagram-handle.tsx'],
    runs: 'in the browser',
    try: 'Zoom in twice, then Fit. Focus the check moves keyboard focus to that node, ready for the arrow keys.',
  },
  'diagram-states': {
    title: 'Every state in your own words',
    live: true,
    files: ['diagram-states.tsx'],
    runs: 'in the browser',
    try: 'Choose gantt for a type that is not drawn yet, prose for text with no diagram, and empty for nothing at all.',
  },
  'diagram-colors': {
    title: 'Where light and dark come from',
    live: true,
    files: ['diagram-colors.tsx'],
    runs: 'in the browser',
    try: 'Choose page, then switch this site between light and dark with the button at the top: the diagram follows. With light or dark it does not, and with system it follows your computer.',
  },
  'marks-basic': {
    title: 'Words on drawn elements',
    live: true,
    files: ['marks-basic.tsx'],
    runs: 'in the browser',
    try: 'Press Test fails: the step turns red at once, and nothing else on the page is drawn again.',
  },
  'marks-content': {
    title: 'A mark read by content of your own',
    live: true,
    files: ['marks-content.tsx'],
    runs: 'in the browser',
    try: 'Press Finish the next step: each card reads its own mark as state.mark.',
  },
  'content-first': {
    title: 'Every node a card',
    live: true,
    files: ['content-first.tsx'],
    runs: 'in the browser',
    try: 'Each step is drawn by one function: the same card, sized by nodeSize before layout. Every node here is a box, which a card fills exactly.',
  },
  'content-box': {
    title: 'The box content is laid out in',
    live: true,
    files: ['content-box.tsx'],
    runs: 'in the browser',
    try: 'The dashed line is each node’s box. On the diamond, the ellipse and the cylinder its corners lie outside the shape, and the centred label stays inside.',
  },
  'content-inner': {
    title: 'Content placed inside the shape',
    live: true,
    files: ['content-inner.tsx'],
    runs: 'in the browser',
    try: 'Each card is placed on the area inside its shape, which the renderer is told as state.inner, and its dashed edge stays inside the outline. Press The whole box to see the same card fill the node’s box and run over the diamond and the ellipse.',
  },
  'content-kinds': {
    title: 'Each kind of node drawn its own way',
    live: true,
    files: ['content-kinds.tsx'],
    runs: 'in the browser',
    try: 'An avatar for the person, cards for the services, a queue with its count, and the check and the store left to the engine. Click and drag to pan: the content moves with the drawing.',
  },
  'content-states': {
    title: 'Selected, pointed at, light and dark',
    live: true,
    files: ['content-states.tsx'],
    runs: 'in the browser',
    try: 'Point at a card, then click it: the renderer is told hovered and selected. Press Dark: it is told the colours changed.',
  },
  'content-control': {
    title: 'A button inside a node',
    live: true,
    files: ['content-control.tsx'],
    runs: 'in the browser',
    try: 'Press Approve: the count goes up and the view does not pan, because the button takes its own clicks.',
  },
  'content-labels': {
    title: 'Labels and a frame title of your own',
    live: true,
    files: ['content-labels.tsx'],
    runs: 'in the browser',
    try: 'The middle labels are chips with a figure from the edge’s meta, the end labels are counts, and the frame’s title carries its region.',
  },
  'stream-replay': {
    title: 'A recorded reply, played back',
    live: true,
    files: ['stream-replay.tsx'],
    runs: 'in the browser, with no model and no key',
    try: 'Press Play again and watch nodes arrive beside what they connect to. Choose Slow to see the held back line, or Keep what grew to see the end without the fresh layout.',
  },
  'large-diagram': {
    title: 'Two thousand services',
    live: true,
    files: ['large-diagram.tsx'],
    runs: 'in the browser',
    heavy: true,
    try: 'Press the three buttons, or zoom with a pinch or Ctrl and the wheel. Near, only the nodes round the view are in the page. Further out the text goes, and from far away the boxes merge into a few paths.',
  },
  'own-view': {
    title: 'A view of your own',
    live: true,
    files: ['own-view.tsx'],
    runs: 'in the browser',
    try: 'Click a step: the handler round the svg finds which one by its data-drawsmith-id.',
  },
  'arriving-text': {
    title: 'A reply as it arrives',
    live: true,
    files: ['arriving-text.tsx'],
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
  'prepared-diagram': {
    title: 'Prepared on the server, clickable in the browser',
    component: PreparedExample,
    files: ['prepared-diagram.tsx'],
    runs: 'when the page is built, then in the browser',
    try: 'The picture was in the HTML before any script ran. Click a step: the handler is the client component’s.',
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
    try: 'Press Run it: each step is marked running, then done, and the lines it takes are marked flowing.',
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
    try: 'The buttons at the end of the tool rail and of the bar open the element list and the inspector over the canvas.',
    full: { href: '/editor', label: 'Open full size' },
  },
  'selection-note': {
    title: 'A note above the selection',
    live: true,
    files: ['selection-note.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
  'floating-editor': {
    title: 'The editor with its floating parts',
    live: true,
    files: ['floating-editor.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
  'connected-copy': {
    title: 'The connected copy, turned on',
    live: true,
    files: ['connected-copy.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
  'dom-editor': {
    title: 'An editor with no framework',
    live: true,
    files: ['dom-editor.ts', 'dom-editor-page.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
    try: 'Click a step, drag it, then press Delete and Ctrl or Cmd with Z. Drag on the empty canvas to select several.',
  },
  'port-click-picker': {
    title: 'A picker on a connection point',
    live: true,
    files: ['port-click-picker.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
  'new-node-request': {
    title: 'Answering a line and a double click',
    live: true,
    files: ['new-node-request.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
  },
  'layout-switch': {
    title: 'One document, three layouts',
    live: true,
    files: ['layout-switch.tsx'],
    runs: 'in the browser',
  },
  'own-editor': {
    title: 'An editor from the hooks',
    live: true,
    files: ['own-editor.tsx'],
    runs: 'in the browser',
  },
  'editor-regions': {
    title: 'Regions of your own',
    live: true,
    files: ['editor-regions.tsx'],
    runs: 'in the browser',
  },
  'model-output': {
    title: 'A model’s document, checked and repaired',
    component: ModelOutput,
    files: ['model-output.tsx'],
    runs: 'when the page is built',
  },
  'read-rows': {
    title: 'The rows of a table, read as cells and written back',
    component: ReadRows,
    files: ['read-rows.tsx'],
    runs: 'when the page is built',
  },
  'describe-doc': {
    title: 'A diagram in words',
    component: DescribeDoc,
    files: ['describe-doc.tsx'],
    runs: 'when the page is built',
  },
  'node-cards': {
    title: 'Nodes drawn as cards of your own',
    live: true,
    files: ['node-cards.tsx'],
    runs: 'in the browser',
  },
  'context-menu': {
    title: 'A context menu of your own',
    live: true,
    files: ['context-menu.tsx'],
    runs: 'in the browser',
  },
  'kanban-board': {
    title: 'A kanban board read from Mermaid and edited',
    live: true,
    files: ['kanban-board.tsx'],
    runs: 'in the browser',
    try: 'Drag a card to another place in its column, or into another column, and watch the Mermaid below follow.',
  },
  'own-shortcuts': {
    title: 'Keys of your own',
    live: true,
    files: ['own-shortcuts.tsx'],
    runs: 'in the browser',
  },
  'own-labels': {
    title: 'The editor’s words, your own',
    live: true,
    files: ['own-labels.tsx'],
    runs: 'in the browser',
  },
  'kind-flowchart': {
    title: 'A flowchart from Mermaid, to edit',
    live: true,
    files: ['kind-flowchart.tsx'],
    runs: 'in the browser',
  },
  'more-kinds': {
    title: 'Every kind in one viewer',
    live: true,
    files: ['more-kinds.tsx', 'kinds.ts'],
    runs: 'in the browser',
  },
  'theme-switch': {
    title: 'Three themes on one diagram',
    live: true,
    files: ['theme-switch.tsx', 'brand-looks.ts'],
    runs: 'in the browser',
  },
  'drawio-file': {
    title: 'A draw.io file in the editor',
    component: DrawioFile,
    files: ['drawio-file.tsx', 'order.drawio'],
    runs: 'when the page is built, then in the browser',
  },
  'editor-png': {
    title: 'PNG in the export dialog',
    live: true,
    files: ['editor-png.tsx'],
    runs: 'in the browser',
  },
  'dash-styles': {
    title: 'Solid, dashed and dotted on a node, a frame and a line',
    live: true,
    folder: true,
    files: [
      { path: 'app/outlines.tsx', tag: 'new' },
      { path: 'app/outlines.json', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'Each column is one look: its frame, its two nodes and the line between them. Switch this site to dark with the button at the top. The dashes and dots keep their spacing.',
  },
};
