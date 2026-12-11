import type { ComponentType } from 'react';
import type { ExampleFile } from '~/lib/example-files';
import CardsInNodes from './cards-in-nodes/app/page';
import { DescribeDoc } from './describe-doc';
import { DrawOnTheServerShown } from './draw-on-the-server-shown';
import { DrawioFile } from './drawio-file';
import { EDITOR_GUIDE_EXAMPLES } from './editor-guides';
import { FILES_GUIDE_EXAMPLES } from './files-guides';
import { FromYourDataShown } from './from-your-data-shown';
import { KeptLooks } from './kept-looks';
import KeyboardAndScreenReaders from './keyboard-and-screen-readers/app/page';
import { KIND_GUIDE_EXAMPLES } from './kind-guides';
import LiveStatus from './live-status/app/page';
import { MarkdownInNextShown } from './markdown-in-next-shown';
import { MermaidRoundTrip } from './mermaid-round-trip';
import { ModelOutput } from './model-output';
import { PreparedExample } from './prepared-diagram';
import { ReadRows } from './read-rows';
import { ServerDrawn } from './server-diagram';
import ShowADiagram from './show-a-diagram/app/page';
import ShowInReact from './show-in-react/app/page';
import { Order } from './smallest-document/app/order';
import { NoScript } from './static-diagram';
import TypeC4 from './type-c4/app/page';
import TypeC4Edit from './type-c4-edit/app/edit/page';
import TypeJourney from './type-journey/app/page';
import TypeJourneyEdit from './type-journey-edit/app/edit/page';
import TypeKanban from './type-kanban/app/page';
import TypeKanbanEdit from './type-kanban-edit/app/edit/page';
import TypeMindMap from './type-mind-map/app/page';
import TypeMindMapEdit from './type-mind-map-edit/app/edit/page';
import TypeRequirement from './type-requirement/app/page';
import TypeRequirementEdit from './type-requirement-edit/app/edit/page';
import TypeSequence from './type-sequence/app/page';
import TypeSequenceEdit from './type-sequence-edit/app/edit/page';
import TypeTimeline from './type-timeline/app/page';
import TypeTimelineEdit from './type-timeline-edit/app/edit/page';
import ViteApp from './vite/src/App';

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
 *  as a stand-in; nothing is added by following imports. */
export interface ExampleEntry {
  title: string;
  /** A Server Component, drawn when the page is built. */
  component?: ComponentType;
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

/** Every live example, by the name an MDX page gives `<Example>`. */
export const EXAMPLES: Record<string, ExampleEntry> = {
  ...EDITOR_GUIDE_EXAMPLES,
  ...FILES_GUIDE_EXAMPLES,
  ...KIND_GUIDE_EXAMPLES,
  'show-a-diagram': {
    title: 'An order flow on a page',
    component: ShowADiagram,
    folder: true,
    files: [
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'app/layout.tsx', tag: 'add' },
    ],
    runs: 'on your server, then in the browser',
    try: 'Hold Ctrl and scroll over the diagram to zoom in. Then drag it to move around.',
  },
  'save-to-your-server': {
    title: 'The order flow, saved to your server',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/order-editor.tsx', tag: 'changed' },
      { path: 'app/edit/page.tsx', tag: 'changed' },
      { path: 'app/api/diagram/route.ts', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'app/order-flow.tsx', tag: 'changed' },
      'app/order-flow.json',
      { path: 'lib/diagram-store.ts', standIn: 'your database' },
    ],
    runs: 'in the browser, saving to your server',
    try: 'Press Add and watch the word beside Redo change from Saving to Saved. On this page the save is answered by the page itself, so a reload starts over. In your app it reaches your route.',
  },
  'use-a-document': {
    title: 'The order flow from a document, with a click',
    live: true,
    folder: true,
    files: [
      { path: 'app/order-flow.tsx', tag: 'new' },
      { path: 'app/order-flow.json', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'Click a stage. The line under the diagram names it.',
  },
  edit: {
    title: 'An editor with three buttons',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/order-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
      'app/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Add. A new stage appears. Drag it somewhere, then press Undo twice.',
  },
  export: {
    title: 'The editor with SVG and PNG buttons, and a PNG route',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/download-buttons.tsx', tag: 'new' },
      { path: 'app/edit/order-editor.tsx', tag: 'changed' },
      { path: 'app/api/diagram/png/route.ts', tag: 'new' },
      { path: 'next.config.ts', tag: 'add' },
      'app/order-flow.json',
      { path: 'lib/diagram-store.ts', standIn: 'your database' },
    ],
    runs: 'in the browser, and the route on your server',
    try: 'Press Add, then PNG. Your browser downloads order-flow.png with the new stage in it.',
  },
  vite: {
    title: 'The order flow in a Vite app',
    component: ViteApp,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/main.tsx', tag: 'add' },
      { path: 'vite.config.ts', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'Hold Ctrl and scroll over the diagram to zoom in. Then drag it to move around.',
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
  'ready-made-editor': {
    title: 'The editor, saving to your server',
    live: true,
    folder: true,
    files: [
      { path: 'app/editor/diagram-editor.tsx', tag: 'new' },
      { path: 'app/editor/page.tsx', tag: 'new' },
      { path: 'app/api/diagram/route.ts', tag: 'new' },
      { path: 'app/layout.tsx', tag: 'add' },
      { path: 'app/globals.css', tag: 'add' },
      'lib/order-flow.json',
      { path: 'lib/diagram-store.ts', standIn: 'your database' },
    ],
    runs: 'in the browser, saving to your server',
    try: 'The editor opens the order flow, the one diagram the stand-in store starts with. Choose the rectangle in the rail, then click an empty part of the canvas. Half a second later the line under the editor says it saved: the editor is narrow here, so it hides the Saved in its bar, and that line belongs to this page. The buttons at the end of the rail and of the bar open the lists and the inspector over the canvas. Choose Export, then PNG picture, to download a picture. On this page the save is answered by the page itself, so a reload starts over.',
  },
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
  'kept-looks': {
    title: 'A card of your own, in a picture',
    component: KeptLooks,
    files: ['kept-looks.tsx'],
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
  'make-room': {
    title: 'Room below a step that grows',
    live: true,
    files: ['make-room.tsx'],
    runs: 'in the browser',
    try: 'Double click the first step, add two lines with Shift and Enter, then press Enter. The steps below move down and the note beside them stays.',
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
  'workflow-builder': {
    title: 'An order workflow in the ready-made editor',
    live: true,
    folder: true,
    files: [
      { path: 'app/workflow/workflow-editor.tsx', tag: 'new' },
      { path: 'workflow/step-types.ts', tag: 'new' },
      { path: 'workflow/order-flow.json', tag: 'new' },
      { path: 'app/workflow/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'There is no Run button here. It arrives on the next page, Run a workflow. Hover Order shipped and drag a line from the point on its right to another step: it is refused, since an end has no outs. Add a step from the three kinds in the rail on the left.',
  },
  'workflow-run': {
    title: 'The order workflow, run on the drawing',
    live: true,
    folder: true,
    files: [
      { path: 'app/workflow/run-controls.tsx', tag: 'new' },
      { path: 'workflow/run-look.ts', tag: 'new' },
      { path: 'app/workflow/workflow-editor.tsx', tag: 'changed' },
      { path: 'workflow/to-engine.ts', tag: 'new' },
      'workflow/step-types.ts',
      'workflow/order-flow.json',
      'app/workflow/page.tsx',
      { path: 'workflow/handlers.ts', standIn: 'your services' },
    ],
    runs: 'in the browser',
    try: 'Press Run under the canvas. Each step turns dark blue while it runs and green when it is done, and the line under the canvas says what is running. Press Stop to end a run where it is. Make Take payment fail is this page’s own button: with it on, Run shows a step that throws, in red, and the line says why.',
  },
  'workflow-steps': {
    title: 'Step cards, settings, and adding and deleting steps',
    live: true,
    folder: true,
    files: [
      { path: 'app/workflow/step-parts.tsx', tag: 'new' },
      { path: 'app/workflow/workflow-editor.tsx', tag: 'changed' },
      { path: 'workflow/step-types.ts', tag: 'changed' },
      { path: 'workflow/order-flow.json', tag: 'changed' },
      'app/workflow/run-controls.tsx',
      'workflow/run-look.ts',
      'workflow/to-engine.ts',
      'app/workflow/page.tsx',
      { path: 'workflow/handlers.ts', standIn: 'your services' },
    ],
    runs: 'in the browser',
    try: 'Select Stock check, set Answer to no under the canvas, and press Run: the order goes to Order cancelled. Add an Action from the rail, select it, and add the step after it from the + button below it. Select Take payment and press Delete: the flow stays joined.',
  },
  'workflow-connections': {
    title: 'Lines the kinds allow, and the problems the rules find',
    live: true,
    folder: true,
    files: [
      { path: 'workflow/step-types.ts', tag: 'changed' },
      { path: 'app/workflow/problems.tsx', tag: 'new' },
      { path: 'app/workflow/run-controls.tsx', tag: 'changed' },
      { path: 'app/workflow/workflow-editor.tsx', tag: 'changed' },
      'app/workflow/step-parts.tsx',
      'workflow/run-look.ts',
      'workflow/to-engine.ts',
      'workflow/order-flow.json',
      'app/workflow/page.tsx',
      { path: 'workflow/handlers.ts', standIn: 'your services' },
    ],
    runs: 'in the browser',
    try: 'Drag a line from the done point of Take payment to Stock check: it is refused, with the reason under it. Then select the line from Stock check to Order cancelled and delete it: a problem appears under the canvas, and Run refuses until you draw it again.',
  },
  'workflow-live': {
    title: 'A run shown live on the drawing',
    live: true,
    folder: true,
    files: [
      { path: 'workflow/run-look.ts', tag: 'changed' },
      { path: 'app/workflow/run-controls.tsx', tag: 'changed' },
      { path: 'app/workflow/step-parts.tsx', tag: 'changed' },
      { path: 'app/workflow/workflow-editor.tsx', tag: 'changed' },
      'app/workflow/problems.tsx',
      'workflow/step-types.ts',
      'workflow/to-engine.ts',
      'workflow/order-flow.json',
      'app/workflow/page.tsx',
      { path: 'workflow/handlers.ts', standIn: 'your services' },
    ],
    runs: 'in the browser',
    try: 'Press Run. Every step says Waiting, then Running and Done on its card, and the line the order is passing along moves. Steps the run never reached say Skipped at the end. Make Take payment fail is this page’s own button: with it on, Take payment says Failed and the run stops there.',
  },
  'workflow-save': {
    title: 'The workflow, saved to your server',
    live: true,
    folder: true,
    files: [
      { path: 'app/workflow/workflow-editor.tsx', tag: 'changed' },
      { path: 'app/workflow/page.tsx', tag: 'changed' },
      { path: 'app/api/workflow/route.ts', tag: 'new' },
      'app/workflow/run-controls.tsx',
      'app/workflow/step-parts.tsx',
      'app/workflow/problems.tsx',
      'workflow/run-look.ts',
      'workflow/step-types.ts',
      'workflow/to-engine.ts',
      'workflow/order-flow.json',
      { path: 'workflow/handlers.ts', standIn: 'your services' },
      { path: 'lib/workflow-store.ts', standIn: 'your database' },
    ],
    runs: 'in the browser, saving to your server',
    try: 'Select Take payment and change its Task under the canvas: the bar at the top says Saving, then Saved. On this page the save is answered by the page itself, so a reload starts over. In your app it reaches your route. Press Run to run what you saved.',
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
  'mermaid-round-trip': {
    title: 'Mermaid read and written back',
    component: MermaidRoundTrip,
    files: ['mermaid-round-trip.tsx'],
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
  'type-mind-map': {
    title: 'A launch plan as a mind map',
    component: TypeMindMap,
    folder: true,
    files: [{ path: 'app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
    try: 'Hold Ctrl and scroll to zoom in on a branch. Each branch from the centre has its own colour.',
  },
  'type-sequence': {
    title: 'A checkout as a sequence diagram',
    component: TypeSequence,
    folder: true,
    files: [{ path: 'app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
    try: 'Follow the messages from the top down. The alt box holds the two answers the card can get.',
  },
  'type-requirement': {
    title: 'The needs of a password reset',
    component: TypeRequirement,
    folder: true,
    files: [{ path: 'app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
    try: 'Read the rows of reset, then follow the three dashed lines into it.',
  },
  'type-timeline': {
    title: 'A year of releases as a timeline',
    component: TypeTimeline,
    folder: true,
    files: [{ path: 'app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
    try: 'Each section has its own colour, and each month holds what shipped in it.',
  },
  'type-journey': {
    title: 'Signing up, as a user journey',
    component: TypeJourney,
    folder: true,
    files: [{ path: 'app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
    try: 'Look for the rose card. That is the worst moment of signing up.',
  },
  'type-kanban': {
    title: 'A sprint as a kanban board',
    component: TypeKanban,
    folder: true,
    files: [{ path: 'app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
    try: 'Each card is coloured by its priority. Fix the label overlap shows its ticket and owner.',
  },
  'type-c4': {
    title: 'A shop’s containers in C4',
    component: TypeC4,
    folder: true,
    files: [{ path: 'app/page.tsx', tag: 'changed' }],
    runs: 'on your server, then in the browser',
    try: 'The frame is the shop. Card processor stands outside it, in grey.',
  },
  'show-in-react': {
    title: 'The order flow, sized, coloured and clickable',
    component: ShowInReact,
    folder: true,
    files: [
      { path: 'app/order-flow.tsx', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'app/order-flow.json', tag: 'new' },
    ],
    runs: 'on your server, then in the browser',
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
    component: FromYourDataShown,
    folder: true,
    files: [
      { path: 'lib/to-diagram.ts', tag: 'new' },
      { path: 'app/services/page.tsx', tag: 'new' },
      { path: 'lib/services-api.ts', standIn: 'your API' },
    ],
    runs: 'on your server, then in the browser',
    try: 'The first map is laid out by the library. The second keeps the places you saved, and Ledger, which had none, is placed beside its neighbour.',
  },
  'markdown-in-next': {
    title: 'A Mermaid fence in a Markdown page',
    component: MarkdownInNextShown,
    folder: true,
    files: [
      { path: 'next.config.ts', tag: 'add' },
      { path: 'mdx-components.tsx', tag: 'new' },
      { path: 'app/guide/page.mdx', tag: 'new' },
    ],
    runs: 'when your app is built',
    try: 'This is what the page holds once built: a still picture with no script of its own, so there is nothing to click here, as on your built page.',
  },
  'cards-in-nodes': {
    title: 'Services drawn as cards',
    component: CardsInNodes,
    folder: true,
    files: [
      { path: 'app/service-map.tsx', tag: 'new' },
      { path: 'app/service-map.css', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'app/services.json', tag: 'new' },
    ],
    runs: 'on your server, then in the browser',
    try: 'Press Restart on the Stock card. It counts as a press on the button, not on the diagram.',
  },
  'live-status': {
    title: 'A deploy shown as it runs',
    component: LiveStatus,
    folder: true,
    files: [
      { path: 'app/deploy-status.tsx', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'lib/deploy-events.ts', standIn: "your server's events" },
    ],
    runs: 'in the browser',
    try: 'Press Start a deploy. Each step turns blue while it runs, then green, and the migration fails in red.',
  },
  'large-service-map': {
    title: 'Two thousand services',
    live: true,
    folder: true,
    heavy: true,
    files: [
      { path: 'app/service-map.tsx', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
      { path: 'lib/service-map.ts', standIn: 'your data' },
    ],
    runs: 'in the browser',
    try: 'Press the three buttons, or zoom with a pinch or Ctrl and the wheel. Watch how many nodes are in the page, and what is drawn, at each zoom.',
  },
  'keyboard-and-screen-readers': {
    title: 'Signing in, for every reader',
    component: KeyboardAndScreenReaders,
    folder: true,
    files: [
      { path: 'app/sign-in-flow.tsx', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
    ],
    runs: 'on your server, then in the browser',
    try: 'Press Tab to reach the diagram, then Down and Right to walk it, and Enter on a stage. Open What a screen reader hears.',
  },
  'type-mind-map-edit': {
    title: 'The launch plan, editable',
    component: TypeMindMapEdit,
    folder: true,
    files: [
      { path: 'app/edit/launch-plan-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser, read on your server',
    try: 'Click Product, then Add a subtopic. Click Marketing and fold it. Undo takes back each step.',
  },
  'type-sequence-edit': {
    title: 'The checkout, editable',
    component: TypeSequenceEdit,
    folder: true,
    files: [
      { path: 'app/edit/checkout-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser, read on your server',
    try: 'Choose Payments and Web app, then Add a message. It goes after the last one. Undo and Redo take it back and forth.',
  },
  'type-requirement-edit': {
    title: 'The password reset, editable',
    component: TypeRequirementEdit,
    folder: true,
    files: [
      { path: 'app/edit/password-reset-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser, read on your server',
    try: 'Click a box, then Copy the selected box. Delete it again, or press Undo. Drag a box, or double click it to change its words.',
  },
  'type-timeline-edit': {
    title: 'The releases, editable',
    component: TypeTimelineEdit,
    folder: true,
    files: [
      { path: 'app/edit/releases-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser, read on your server',
    try: 'Click Public beta, then Add an event under it. Click October, then Add a period beside it. Undo takes back each step.',
  },
  'type-journey-edit': {
    title: 'Signing up, editable',
    component: TypeJourneyEdit,
    folder: true,
    files: [
      { path: 'app/edit/sign-up-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser, read on your server',
    try: 'Click the stage Sign up, then Add a step under it, or Add a stage beside it. Undo takes back each step.',
  },
  'type-kanban-edit': {
    title: 'The sprint board, editable',
    component: TypeKanbanEdit,
    folder: true,
    files: [
      { path: 'app/edit/sprint-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser, read on your server',
    try: 'Choose Done, then Add a card. Undo takes it back. You can also drag a card to another column.',
  },
  'type-c4-edit': {
    title: 'The shop, editable',
    component: TypeC4Edit,
    folder: true,
    files: [
      { path: 'app/edit/shop-editor.tsx', tag: 'new' },
      { path: 'app/edit/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser, read on your server',
    try: 'Click Orders API, then Add the same kind beside it. Undo and Redo take it back and forth.',
  },
  'choose-layout': {
    title: 'The order flow editor with layout buttons',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/layout-buttons.tsx', tag: 'new' },
      { path: 'app/edit/order-editor.tsx', tag: 'add' },
      'app/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Down: the flow is laid out top to bottom in one step. Drag Card payment away, then press Auto layout and it goes back in line. Drag it away again, press Lock, then Auto layout: it stays where you put it.',
  },
  'custom-layout': {
    title: 'Steps laid out by a grid of your own',
    live: true,
    folder: true,
    files: [
      { path: 'lib/grid-layout.ts', tag: 'new' },
      { path: 'app/steps/steps.tsx', tag: 'new' },
      { path: 'app/steps/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Add a step: the steps drawn stay in their cells and the new one takes the next. Remove the second step, and its cell stays empty until Start again.',
  },
  'layout-dagre': {
    title: 'Services laid out by dagre',
    live: true,
    folder: true,
    files: [
      { path: 'lib/dagre-layout.ts', tag: 'new' },
      { path: 'lib/hold-still.ts', tag: 'new' },
      { path: 'app/services/services.tsx', tag: 'new' },
      { path: 'app/services/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Add a service: dagre lays everything out again and the drawing stays where it was. Press Editor, drag a service away, then press Auto layout to have dagre put it back.',
  },
  'layout-d3-hierarchy': {
    title: 'A team laid out by d3-hierarchy',
    live: true,
    folder: true,
    files: [
      { path: 'lib/tidy-tree-layout.ts', tag: 'new' },
      { path: 'lib/hold-still.ts', tag: 'new' },
      { path: 'app/team/team.tsx', tag: 'new' },
      { path: 'app/team/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press A line across: the document is no longer a tree, the router draws that line and the layout says so below. Press Editor, select a person and press Delete, and the tree closes up.',
  },
  'layout-elk': {
    title: 'A network laid out by your own ELK',
    live: true,
    folder: true,
    files: [
      { path: 'lib/elk-layout.ts', tag: 'new' },
      { path: 'lib/hold-still.ts', tag: 'new' },
      { path: 'app/network/network.tsx', tag: 'new' },
      { path: 'app/network/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press radial and mrtree to lay the same network out with another ELK algorithm. Press Editor, drag a machine, then press Auto layout.',
  },
  'layout-d3-force': {
    title: 'People laid out by d3-force',
    live: true,
    folder: true,
    files: [
      { path: 'lib/force-layout.ts', tag: 'new' },
      { path: 'app/people/people.tsx', tag: 'new' },
      { path: 'app/people/page.tsx', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Press Add a person a few times: the people drawn before move a little and the new one finds room. Press Start again, and the first five settle afresh.',
  },
  edges: {
    title: 'The editor with controls for a line',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/line-controls.tsx', tag: 'new' },
      { path: 'app/edit/order-editor.tsx', tag: 'changed' },
      'app/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Click the line labelled now. Choose curved, then the end dot, then right for where it leaves. Then click the line from Send an invoice to Order placed, drag the middle of its upright stretch to bend it, and press Clear bends.',
  },
  rotate: {
    title: 'The editor with buttons that turn a stage',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/turn-buttons.tsx', tag: 'new' },
      { path: 'app/edit/order-editor.tsx', tag: 'changed' },
      'app/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Click Card payment, then Turn right. Its lines follow. Then drag the round handle off its top right corner, and hold Shift to turn in steps of 15 degrees.',
  },
  'several-diagrams': {
    title: 'A mind map and a sequence diagram beside the order flow',
    live: true,
    folder: true,
    files: [
      { path: 'app/edit/region-buttons.tsx', tag: 'new' },
      { path: 'app/edit/order-editor.tsx', tag: 'changed' },
      'app/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Add a mind map, Add a sequence diagram, then Show all. Drag a region by the chip above its corner. Select a topic and press Tab to add one. The order flow stays where it is.',
  },
  trees: {
    title: 'An org chart to edit',
    live: true,
    folder: true,
    files: [
      { path: 'app/org/org-chart.tsx', tag: 'new' },
      { path: 'app/org/page.tsx', tag: 'new' },
      { path: 'app/org/team.json', tag: 'new' },
    ],
    runs: 'in the browser',
    try: 'Click Omar Nasser and press Add a report. Click Yusuf Karim and press Fold or open to show Finance. Then press Lay out again. People with no reports stand in a column once a manager has more than two.',
  },
  icons: {
    title: 'Icons on the order flow, and in the editor',
    live: true,
    folder: true,
    files: [
      { path: 'app/icons.ts', tag: 'new' },
      { path: 'app/order-flow.json', tag: 'changed' },
      { path: 'app/order-flow.tsx', tag: 'add' },
      { path: 'app/editor/diagram-editor.tsx', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'Choose The ready-made editor. Select Card payment and open the inspector with the button at the right end of the bar. Open its Icon field: Acme holds the two icons of your own, beside the sixty built in. Choose the till and Card payment draws it.',
  },
  'custom-shapes': {
    title: 'A gate shape on the order flow, and on the rail',
    live: true,
    folder: true,
    files: [
      { path: 'app/shapes.ts', tag: 'new' },
      { path: 'app/order-flow.json', tag: 'changed' },
      { path: 'app/order-flow.tsx', tag: 'add' },
      { path: 'app/editor/diagram-editor.tsx', tag: 'add' },
    ],
    runs: 'in the browser',
    try: 'Choose The ready-made editor. Press the three dots at the foot of the shapes on the rail: Gate is under Your shapes. Press it, then press the canvas. The button at the right end of the bar opens the inspector, which says Node · Gate.',
  },
  rtl: {
    title: 'The order flow in Arabic, and the editor reading from the right',
    live: true,
    folder: true,
    files: [
      { path: 'app/order-flow.tsx', tag: 'changed' },
      { path: 'app/order-flow.json', tag: 'changed' },
      { path: 'app/editor/diagram-editor.tsx', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'Choose The ready-made editor. The rail is on the right and every word is in Arabic. The button at the left end of the bar opens the inspector, on the left, and the last button of the rail opens the lists. Select Cart and press the left arrow key: it moves left, and the history in the lists says نقل Cart.',
  },
  theme: {
    title: 'Two brands, light and dark, on the same diagrams',
    live: true,
    folder: true,
    files: [
      { path: 'app/brand-diagrams.tsx', tag: 'new' },
      { path: 'app/brand.css', tag: 'new' },
      { path: 'lib/brand-theme.ts', tag: 'new' },
      { path: 'app/brand/page.tsx', tag: 'new' },
      { path: 'app/layout.tsx', tag: 'add' },
      {
        path: 'app/mode-buttons.tsx',
        standIn: "your app's light and dark switch",
      },
    ],
    runs: 'in the browser',
    try: "Press Clay, then Harbour. The same two diagrams change colour. Press Dark: this whole site turns dark, as your app does, and the diagrams take the brand's dark colours. The refund diagram keeps its square corners and heavy lines in every brand.",
  },
  fonts: {
    title: 'The editor, the PNG and the route in your own font',
    live: true,
    folder: true,
    files: [
      { path: 'lib/brand-fonts.ts', tag: 'new' },
      { path: 'lib/fonts/source-serif-4-500.ts', tag: 'new' },
      { path: 'lib/fonts/source-serif-4-600.ts', tag: 'new' },
      { path: 'app/layout.tsx', tag: 'add' },
      { path: 'app/edit/order-editor.tsx', tag: 'changed' },
      { path: 'app/edit/download-buttons.tsx', tag: 'changed' },
      { path: 'app/api/diagram/png/route.ts', tag: 'changed' },
      { path: 'app/order-flow.tsx', tag: 'changed' },
      'app/order-flow.json',
      { path: 'lib/diagram-store.ts', standIn: 'your database' },
    ],
    runs: 'in the browser, and the route on your server',
    try: 'The labels are in Source Serif 4. Press Add and type a long name into the new stage: its box grows to fit the words. Then press PNG. The picture is in the same font.',
  },
  'read-on-a-phone': {
    title: 'A wide release flow that reads on a phone',
    live: true,
    folder: true,
    files: [
      { path: 'app/release-flow.tsx', tag: 'new' },
      { path: 'app/release-flow.json', tag: 'new' },
      { path: 'app/page.tsx', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'Both frames are as wide as a phone. On the left the flow is fitted whole and its words are too small to read. On the right it opens with its labels at 12 pixels, from its first stage: drag it, or swipe, to reach the rest. Press Show it all, then Back to the start.',
  },
  'mono-font-set': {
    title: 'Service names in the ready-made monospace set',
    live: true,
    folder: true,
    files: [
      { path: 'app/services.tsx', tag: 'new' },
      { path: 'app/services.json', tag: 'new' },
      { path: 'app/layout.tsx', tag: 'add' },
      { path: 'app/page.tsx', tag: 'changed' },
    ],
    runs: 'in the browser',
    try: 'The four services are in Cascadia Mono, the Arabic notice too, and each box fits its words. Checkout page and the line label stay in Fustat.',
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
