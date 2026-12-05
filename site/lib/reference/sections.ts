/*
 * How the generated reference pages are divided, in one place, so the
 * pages, their "on this page" rail and the site's check that each page is
 * complete read the same list.
 */

/** As much of a JSON Schema as the format page reads. */
export interface JsonSchema {
  description?: string;
  type?: string | string[];
  $ref?: string;
  const?: unknown;
  enum?: readonly unknown[];
  anyOf?: readonly JsonSchema[];
  items?: JsonSchema;
  pattern?: string;
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  $defs?: Record<string, JsonSchema>;
}

/** One object of the format: the document itself (no `def`) or one of the
 *  schema's definitions. */
export interface FormatSection {
  id: string;
  title: string;
  def?: string;
}

/** The objects of the format, in the order the page shows them. */
export const FORMAT_SECTIONS: readonly FormatSection[] = [
  { id: 'document', title: 'The document' },
  { id: 'node', title: 'A node', def: 'DiagramNode' },
  { id: 'node-style', title: 'A node’s style', def: 'NodeStyle' },
  { id: 'edge', title: 'An edge', def: 'DiagramEdge' },
  { id: 'edge-style', title: 'An edge’s style', def: 'EdgeStyle' },
  { id: 'group', title: 'A group', def: 'DiagramGroup' },
  { id: 'group-style', title: 'A group’s style', def: 'GroupStyle' },
  { id: 'group-layout', title: 'A group’s own layout', def: 'GroupLayout' },
  {
    id: 'text-run',
    title: 'A run of a label in several looks',
    def: 'TextRun',
  },
  { id: 'notation', title: 'Where a document was read from', def: 'Notation' },
  { id: 'doc-icon', title: 'An icon the document carries', def: 'DocIcon' },
  { id: 'icon-path', title: 'A path of an icon', def: 'IconPath' },
  { id: 'branch', title: 'A branch of a fragment', def: 'FragmentBranch' },
  { id: 'message-range', title: 'A range of messages', def: 'MessageRange' },
  { id: 'padding', title: 'Padding', def: 'Padding' },
  { id: 'point', title: 'A point', def: 'Point' },
];

/** The value types the format names, listed after the objects. */
export const VALUE_TYPES: readonly string[] = [
  'Id',
  'Color',
  'ShapeName',
  'ArrowHead',
  'PortName',
  'FontName',
  'LayoutName',
  'GroupLayoutName',
  'Meta',
];

/** An entry whose hooks the hooks page lists, and its declarations. */
export interface HookEntry {
  name: string;
  types: string;
}

/** The entries with hooks, in the order the page lists them. */
export const HOOK_ENTRIES: readonly HookEntry[] = [
  { name: '@drawsmith/react', types: 'packages/react/dist/index.d.ts' },
  { name: '@drawsmith/react/edit', types: 'packages/react/dist/edit.d.ts' },
];
