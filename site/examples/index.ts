import type { ComponentType } from 'react';
import { DescribeDoc } from './describe-doc';
import { DrawioFile } from './drawio-file';
import { MermaidRoundTrip } from './mermaid-round-trip';
import { ModelOutput } from './model-output';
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
  lines: {
    title: 'Lines of every kind',
    live: true,
    files: ['lines.tsx'],
    doc: 'lines.drawsmith.json',
    runs: 'in the browser',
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
