import type { ComponentType } from 'react';
import { DescribeDoc } from './describe-doc';
import { DrawioFile } from './drawio-file';
import { KeptLooks } from './kept-looks';
import { MermaidRoundTrip } from './mermaid-round-trip';
import { ModelOutput } from './model-output';
import { PreparedExample } from './prepared-diagram';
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
  /** What to try and what the reader will see, shown above the result. */
  try?: string;
  /** Heavy to load or to run: it waits until the reader asks for it. */
  heavy?: boolean;
}

/** Every live example, by the name an MDX page gives `<Example>`. */
export const EXAMPLES: Record<string, ExampleEntry> = {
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
    try: 'Switch this site between light and dark with the button at the top: with page the diagram follows, with light or dark it does not, and system follows your computer.',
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
  'themed-diagram': {
    try: 'The diagram takes its colours from variables set on the element round it, in light and dark alike.',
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
  },
  'editor-icons': {
    title: 'The editor with icons of your own',
    live: true,
    files: ['editor-icons.tsx'],
    doc: 'checkout.drawsmith.json',
    runs: 'in the browser',
    try: 'Select a node and open Icon in the inspector. Choose Acme for the two icons this page gives, or Custom to paste SVG code of your own. Then change its size, colour and place under the field. In the tool rail, the item after the note shape is the icon node: press it, then press the canvas.',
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
  'workflow-package': {
    title: 'Step kinds, rules and a run',
    live: true,
    files: ['workflow-package.tsx', 'workflow-package-frame.tsx'],
    runs: 'in the browser',
    try: 'Press Run: the trigger hands on 250, the condition sends it by yes, and the marks follow the run. Delete the line into Small and press Run again to see what the rules find.',
  },
  'workflow-builder': {
    title: 'The workflow builder',
    live: true,
    files: ['workflow-builder.tsx'],
    runs: 'in the browser',
  },
  'workflow-steps': {
    title: 'Steps of your own, with cards',
    live: true,
    files: ['workflow-steps.tsx', 'workflow-setup.tsx'],
    runs: 'in the browser',
  },
  'workflow-rules': {
    title: 'Connections and problems',
    live: true,
    files: ['workflow-rules.tsx'],
    runs: 'in the browser',
  },
  'workflow-settings': {
    title: 'A step’s settings in the inspector',
    live: true,
    files: ['workflow-settings.tsx'],
    runs: 'in the browser',
  },
  'workflow-adding': {
    title: 'Adding and deleting steps',
    live: true,
    files: ['workflow-adding.tsx'],
    runs: 'in the browser',
  },
  'workflow-graph': {
    title: 'The drawing read as a graph',
    live: true,
    files: ['workflow-graph.tsx'],
    runs: 'in the browser',
  },
  'workflow-run': {
    title: 'A run on the drawing',
    live: true,
    files: ['workflow-run.tsx'],
    runs: 'in the browser',
  },
  'brand-theme': {
    title: 'A theme of a brand’s own',
    live: true,
    files: ['brand-theme.tsx'],
    runs: 'in the browser',
  },
  'layout-switch': {
    title: 'One document, three layouts',
    live: true,
    files: ['layout-switch.tsx'],
    runs: 'in the browser',
  },
  'own-layout': {
    title: 'A grid layout of your own',
    live: true,
    files: ['own-layout.tsx', 'grid-layout.ts'],
    runs: 'in the browser',
    try: 'Press Add a step: the steps drawn stay in their cells and the new one takes the next. Remove the second step, and its cell stays empty until Start again.',
  },
  'dagre-layout': {
    title: 'A layered layout by dagre',
    live: true,
    files: ['dagre-example.tsx', 'dagre-layout.ts'],
    runs: 'in the browser',
    try: 'Press Add a service: dagre lays everything out again and the drawing stays where it was. Press Editor, drag a service away, then press Auto layout to have dagre put it back.',
  },
  'tidy-tree-layout': {
    title: 'A tree by d3-hierarchy',
    live: true,
    files: ['tidy-tree-example.tsx', 'tidy-tree-layout.ts'],
    runs: 'in the browser',
    try: 'Press A line across: the document is no longer a tree, the router draws that line and the layout says so below. Press Editor, select a person and press Delete, and the tree closes up.',
  },
  'elk-layout': {
    title: 'ELK with options of your own',
    live: true,
    files: ['elk-example.tsx', 'elk-layout.ts'],
    runs: 'in the browser',
    try: 'Press radial and mrtree to lay the same network out with another ELK algorithm. Press Editor, drag a machine, then press Auto layout.',
  },
  'force-layout': {
    title: 'A force layout by d3-force',
    live: true,
    files: ['force-example.tsx', 'force-layout.ts'],
    runs: 'in the browser',
    try: 'Press Add a person a few times: the people drawn before move a little and the new one finds room. Press Start again, and the first five settle afresh.',
  },
  lines: {
    title: 'Lines of every kind',
    live: true,
    files: ['lines.tsx'],
    doc: 'lines.drawsmith.json',
    runs: 'in the browser',
  },
  'turned-nodes': {
    title: 'Turned nodes',
    live: true,
    files: ['turned-nodes.tsx'],
    doc: 'turned-nodes.drawsmith.json',
    runs: 'in the browser',
    try: 'Select a node and drag the round handle off its top right corner. Hold Shift to turn in steps of 15 degrees. Press Escape while dragging to put it back.',
  },
  'own-shape': {
    title: 'A shape of your own',
    live: true,
    files: ['own-shape.tsx'],
    runs: 'in the browser',
  },
  'own-editor': {
    title: 'An editor from the hooks',
    live: true,
    files: ['own-editor.tsx'],
    runs: 'in the browser',
  },
  'editor-arabic': {
    title: 'The editor in Arabic',
    live: true,
    files: ['editor-arabic.tsx'],
    runs: 'in the browser',
  },
  'editor-regions': {
    title: 'Regions of your own',
    live: true,
    files: ['editor-regions.tsx'],
    runs: 'in the browser',
  },
  'png-in-page': {
    title: 'A PNG made in the page',
    live: true,
    files: ['png-in-page.tsx'],
    runs: 'in the browser',
  },
  'model-output': {
    title: 'A model’s document, checked and repaired',
    component: ModelOutput,
    files: ['model-output.tsx'],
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
  'side-by-side': {
    title: 'A mind map beside a flowchart',
    live: true,
    files: ['side-by-side.tsx'],
    runs: 'in the browser',
    try: 'Hover the map and drag it by the chip above its corner, or select a topic and press Tab to add one. The steps beside it stay where they are.',
  },
  'kanban-board': {
    title: 'A kanban board read from Mermaid and edited',
    live: true,
    files: ['kanban-board.tsx'],
    runs: 'in the browser',
    try: 'Drag a card to another place in its column, or into another column, and watch the Mermaid below follow.',
  },
  autosave: {
    title: 'A document kept and saved by the page',
    live: true,
    files: ['autosave.tsx'],
    runs: 'in the browser',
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
  'icon-nodes': {
    title: 'Nodes with icons',
    live: true,
    files: ['icon-nodes.tsx'],
    runs: 'in the browser',
  },
  'icon-places': {
    title: 'Where an icon stands',
    live: true,
    files: ['icon-places.tsx'],
    runs: 'in the browser',
    try: 'Compare the top row, where only the place of the icon changes, with the tall nodes under it, where alignment moves the icon and the label together.',
  },
  'icon-styles': {
    title: 'An icon sized and coloured',
    live: true,
    files: ['icon-styles.tsx'],
    runs: 'in the browser',
    try: 'The last node is a text element. It names the same icon as the others and draws none.',
  },
  'icon-in-document': {
    title: 'Icons the document carries',
    live: true,
    files: ['icon-in-document.tsx'],
    runs: 'in the browser',
    try: 'No icon set is given here. Both marks come from the document, one in its own colours and one in the node colour.',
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
};
