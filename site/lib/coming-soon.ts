/*
 * What is planned beyond this beta, as one list. Each line is planned, not
 * promised, and has no date. When a line ships, take it out here and the
 * page follows.
 */

/** One group of plans. */
export interface PlanGroup {
  title: string;
  /** Where things stand today, in a sentence. */
  today?: string;
  plans: string[];
}

/** A page that is planned, shown in the sidebar where it will go and
 *  marked as coming soon. `group` is the title of the plans it belongs
 *  to, which the entry links to on the Coming soon page. */
export interface PlannedPage {
  /** The sidebar section it will join. */
  section: string;
  name: string;
  group: string;
}

/** The planned pages, in the order the sidebar shows them. When one is
 *  written, take its line out. */
export const PLANNED_PAGES: PlannedPage[] = [
  { section: 'Start', name: 'Use it in Vue', group: 'More frameworks' },
  { section: 'Start', name: 'Use it in Svelte', group: 'More frameworks' },
  { section: 'Start', name: 'A web component', group: 'More frameworks' },
  { section: 'Guides', name: 'Read PlantUML', group: 'More ways in and out' },
  { section: 'Guides', name: 'Export to PDF', group: 'More ways in and out' },
  {
    section: 'Guides',
    name: 'Skills for coding assistants',
    group: 'For models',
  },
  {
    section: 'Reference',
    name: 'Rich text, layers and pages',
    group: 'More in the document',
  },
];

/** Everything planned, by group. */
export const COMING_SOON: PlanGroup[] = [
  {
    title: 'More frameworks',
    today:
      'The viewer and the editor are React today. The engine and the editing session already have no React in them.',
    plans: [
      'Bindings for Vue and for Svelte.',
      'A web component, for any page or framework.',
    ],
  },
  {
    title: 'More to draw',
    plans: [
      'Family trees, with couples and their children.',
      'Fault trees, with AND and OR gates.',
      'Swimlanes that keep their steps in their lanes as the diagram changes.',
    ],
  },
  {
    title: 'More in the document',
    plans: [
      'Rich text in labels: bold, italic, code and links inside one label.',
      'Layers, to show and hide parts of a diagram together.',
      'Pages, several diagrams in one document.',
      'Rotation and flips of shapes.',
      'Shadow and opacity on shapes and lines.',
    ],
  },
  {
    title: 'More ways in and out',
    plans: [
      'Reading PlantUML.',
      'Tidying Mermaid text and colouring it, as a formatter would.',
      'PDF, beside SVG and PNG.',
      'Writing draw.io files.',
    ],
  },
  {
    title: 'More for editors',
    plans: [
      'Rotating shapes by a handle, as a behaviour a host turns on.',
      'Freehand drawing, as a behaviour a host turns on.',
    ],
  },
  {
    title: 'For models',
    today:
      'A model writes Mermaid or the document as text, and the viewer draws it as it arrives. The document format and the list of changes a program may make are published as JSON Schema, so a model can be given them as they are.',
    plans: [
      'The docs in a form made for a model to read, in one file.',
      'Skills for coding assistants, which teach them the document format and the API.',
    ],
  },
];
