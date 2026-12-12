/*
 * The sections of the docs rebuilt to the docs' standard: every guide page
 * with its parts in order, every name it uses introduced and linked, every
 * example opening on code, and the section's reference complete. The
 * site's check holds these sections to it, so the next section is added by
 * a line here.
 */

/** One rebuilt section: the package it documents, its overview, its
 *  guides in order, and the reference and example pages the overview
 *  links, each by its address. */
export interface RebuiltSection {
  name: string;
  /** The key the reference's comments are linked under for the
   *  package's entries (`pageOfEntry` in `components/api.tsx`), and those
   *  of the entries below it. */
  section: string;
  /** The page that maps the section. Absent where the reference hub does
   *  that, as for a section written as task pages. */
  overview?: string;
  /** How its guides are written: in the six parts of `GUIDE_PARTS`, or as
   *  task pages (what you end with, the example, steps, checks). */
  pattern: 'parts' | 'task';
  guides: readonly string[];
  reference: readonly string[];
  examples: readonly string[];
}

/** Each rebuilt section. Its names' reference is in the reference area,
 *  which the check holds whole for every package. */
export const REBUILT_SECTIONS: readonly RebuiltSection[] = [
  {
    name: '@drawsmith/react',
    section: '/docs/packages/react',
    pattern: 'task',
    guides: [
      '/docs/guides/diagram',
      '/docs/guides/server',
      '/docs/guides/model-output',
      '/docs/guides/from-your-data',
      '/docs/guides/custom-nodes',
      '/docs/guides/live-status',
      '/docs/guides/large-diagrams',
      '/docs/guides/accessibility',
      '/docs/reference/custom-viewer',
    ],
    reference: ['/docs/reference/react'],
    examples: [],
  },
  // The reference's pages written by hand: its home and the lists read
  // from the code. They have no guides and no parts, and are held to
  // naming every name of the API with a link to its entry. The pages
  // whose lists a component draws (the format, commands, shapes, theme
  // variables, warnings and keys) are not listed: those lists print
  // names with no links.
  {
    name: 'The reference written by hand',
    section: '/docs/reference/by-hand',
    pattern: 'task',
    guides: [],
    reference: [],
    examples: [
      '/docs/reference',
      '/docs/reference/extensions',
      '/docs/reference/editor-templates',
    ],
  },
  // The Learn area, by its groups in the sidebar. A page with no live
  // result of its own (the choice between the two editors, the page on
  // the same app in Next.js, the help pages) is listed with the
  // examples, as the reference's pages above are, so it is held to its
  // names and not to a live result.
  {
    name: 'Learn: the path',
    section: '/docs/learn/the-path',
    pattern: 'task',
    guides: [
      '/docs/learn/show-a-diagram',
      '/docs/learn/use-a-document',
      '/docs/learn/edit',
      '/docs/learn/save-to-your-server',
      '/docs/learn/export',
    ],
    reference: [],
    examples: ['/docs/learn/ready-made-editor', '/docs/learn/nextjs'],
  },
  // What can you rely on is not listed: the promise it includes names
  // the Mermaid reader's own types, which have no entry.
  {
    name: 'Learn: concepts',
    section: '/docs/learn/concepts',
    pattern: 'task',
    guides: [
      '/docs/learn/how-it-works',
      '/docs/learn/document',
      '/docs/learn/editing-model',
      '/docs/learn/formats',
    ],
    reference: [],
    examples: [],
  },
  {
    name: 'Learn: help',
    section: '/docs/learn/help',
    pattern: 'task',
    guides: [],
    reference: [],
    examples: ['/docs/learn/troubleshooting', '/docs/learn/glossary'],
  },
  // The Guides area, by its groups in the sidebar. The pages of "Show
  // diagrams" not in the section above are here.
  {
    name: 'Guides: show diagrams',
    section: '/docs/guides/show-diagrams',
    pattern: 'task',
    guides: ['/docs/guides/markdown'],
    reference: [],
    examples: [],
  },
  {
    name: 'Guides: diagram types',
    section: '/docs/guides/diagram-types',
    pattern: 'task',
    guides: [
      '/docs/guides/mind-maps',
      '/docs/guides/sequence-diagrams',
      '/docs/guides/requirement-diagrams',
      '/docs/guides/timelines',
      '/docs/guides/journeys',
      '/docs/guides/kanban-boards',
      '/docs/guides/c4',
    ],
    reference: [],
    examples: [],
  },
  {
    name: 'Guides: style',
    section: '/docs/guides/style',
    pattern: 'task',
    guides: [
      '/docs/guides/theme',
      '/docs/guides/fonts',
      '/docs/guides/icons',
      '/docs/guides/custom-shapes',
      '/docs/guides/rtl',
    ],
    reference: [],
    examples: [],
  },
  {
    name: 'Guides: layout',
    section: '/docs/guides/layout-group',
    pattern: 'task',
    guides: [
      '/docs/guides/layout',
      '/docs/guides/custom-layout',
      '/docs/guides/layout-dagre',
      '/docs/guides/layout-d3-hierarchy',
      '/docs/guides/layout-elk',
      '/docs/guides/layout-d3-force',
      '/docs/guides/edges',
      '/docs/guides/rotate',
      '/docs/guides/several-diagrams',
      '/docs/guides/trees',
    ],
    reference: [],
    examples: [],
  },
  {
    name: 'Guides: build an editor',
    section: '/docs/guides/build-an-editor',
    pattern: 'task',
    guides: [
      '/docs/guides/own-editor',
      '/docs/guides/save-and-load',
      '/docs/guides/permissions',
      '/docs/guides/shortcuts',
      '/docs/guides/translate',
      '/docs/guides/context-menu',
      '/docs/guides/floating',
      '/docs/guides/canvas-overlays',
      '/docs/guides/extensions',
      '/docs/guides/change-in-code',
      '/docs/guides/editor-model-answer',
      '/docs/guides/check',
      '/docs/guides/no-react',
    ],
    reference: [],
    examples: [],
  },
  {
    name: 'Guides: the ready-made editor',
    section: '/docs/guides/the-ready-made-editor',
    pattern: 'task',
    guides: [
      '/docs/guides/ready-made-editor',
      '/docs/guides/editor-panels',
      '/docs/guides/editor-export',
      '/docs/guides/editor-style',
    ],
    reference: [],
    examples: [],
  },
  {
    name: 'Guides: workflows',
    section: '/docs/guides/workflows',
    pattern: 'task',
    guides: [
      '/docs/guides/workflow-builder',
      '/docs/guides/workflow-run',
      '/docs/guides/workflow-steps',
      '/docs/guides/workflow-connections',
      '/docs/guides/workflow-live',
      '/docs/guides/workflow-save',
    ],
    reference: [],
    examples: [],
  },
  // The command line pages run nothing on the page, so they are listed
  // with the examples, as the help pages of Learn are.
  {
    name: 'Guides: files and pictures',
    section: '/docs/guides/files-and-pictures',
    pattern: 'task',
    guides: [
      '/docs/guides/files',
      '/docs/guides/export-browser',
      '/docs/guides/export-server',
      '/docs/guides/export-pdf',
      '/docs/guides/export-fidelity',
    ],
    reference: [],
    examples: ['/docs/guides/cli', '/docs/guides/ci'],
  },
];

/** Whether a page's address is one of a rebuilt section's own pages. */
export function isRebuilt(page: string): boolean {
  return REBUILT_SECTIONS.some(
    s =>
      (s.overview !== undefined && page === s.overview) ||
      s.guides.includes(page) ||
      s.examples.includes(page) ||
      page === s.section ||
      page.startsWith(`${s.section}/`)
  );
}

/** The parts of a guide page after its opening and its first result, in
 *  the order they come. A page marks where each starts with `<Part>`. */
export const GUIDE_PARTS = [
  { id: 'steps', title: 'Step by step' },
  { id: 'names', title: 'Every name, typed' },
  { id: 'cases', title: 'The cases you meet next' },
  { id: 'how', title: 'How it works' },
  { id: 'limits', title: 'What it does not do' },
  { id: 'next', title: 'Where to go next' },
] as const;

/** One of the parts. */
export type GuidePart = (typeof GUIDE_PARTS)[number]['id'];
