/*
 * What is known and what is planned, as one list the roadmap board draws.
 * Each item is written for someone using the packages: what it means for
 * them, what to do meanwhile where there is something to do, and for a
 * planned item what it will let them do. Planned means intended: no item
 * has a date. When an item ships, take it out here and the board, the
 * sidebar's planned pages and the home page follow.
 *
 * The list is plain data in one shape, `RoadmapItem`, so it can later be
 * read from somewhere else (a file kept by hand, or issues on GitHub) and
 * checked by `roadmapProblems` before the site is built.
 */

import { SITE } from './site';

/** The board's columns, in the order they stand. */
export const ROADMAP_STATUSES = [
  'limit',
  'considered',
  'planned',
  'next',
] as const;
/** Which column an item stands in. */
export type RoadmapStatus = (typeof ROADMAP_STATUSES)[number];

/** What sort of item it is. */
export const ROADMAP_KINDS = ['limit', 'feature', 'improvement'] as const;
/** A limit of today, a feature that does not exist yet, or an
 *  improvement to what exists. */
export type RoadmapKind = (typeof ROADMAP_KINDS)[number];

/** The part of Drawsmith an item is about. */
export const ROADMAP_AREAS = [
  'engine',
  'viewer',
  'editor',
  'export',
  'formats',
  'docs',
  'frameworks',
  'assistants',
] as const;
/** One part of Drawsmith. */
export type RoadmapArea = (typeof ROADMAP_AREAS)[number];

/** A link an item gives after its words. */
export interface RoadmapLink {
  label: string;
  href: string;
}

/** One item on the board. */
export interface RoadmapItem {
  /** Stable: the item's address is `/docs/roadmap#<id>`. */
  id: string;
  /** A few words. */
  title: string;
  status: RoadmapStatus;
  kind: RoadmapKind;
  area: RoadmapArea;
  /** A few plain sentences. Names in backticks are set as code. */
  description: string;
  links?: RoadmapLink[];
}

/** A column: its heading, the id it is reached by, and a line under it. */
export interface RoadmapColumn {
  status: RoadmapStatus;
  id: string;
  title: string;
  note: string;
}

/** The columns, in order. */
export const ROADMAP_COLUMNS: RoadmapColumn[] = [
  {
    status: 'limit',
    id: 'known-limits',
    title: 'Known limits',
    note: 'True today, with no plan to change them soon.',
  },
  {
    status: 'considered',
    id: 'considered',
    title: 'Being considered',
    note: 'Ideas we may take up. Not promised.',
  },
  {
    status: 'planned',
    id: 'planned',
    title: 'Planned',
    note: 'Intended, in no order and with no date.',
  },
  {
    status: 'next',
    id: 'next',
    title: 'Next',
    note: 'Being built now.',
  },
];

/** The words for each kind, on its tag. */
export const KIND_NAMES: Record<RoadmapKind, string> = {
  limit: 'Limit',
  feature: 'Feature',
  improvement: 'Improvement',
};

/** The words for each area, on its tag. */
export const AREA_NAMES: Record<RoadmapArea, string> = {
  engine: 'Engine',
  viewer: 'Viewer',
  editor: 'Editor',
  export: 'Export',
  formats: 'Formats',
  docs: 'Docs',
  frameworks: 'Frameworks',
  assistants: 'Assistants',
};

const ISSUES = `${SITE.repository}/issues`;

/** Every item, column by column. */
export const ROADMAP: RoadmapItem[] = [
  /* ------------------------------------------------- known limits */
  {
    id: 'browsers',
    title: 'Chromium and WebKit are the browsers it is held to',
    status: 'limit',
    kind: 'limit',
    area: 'viewer',
    description:
      'Every release works in Chromium and in WebKit, the engine behind Safari, by mouse, by touch and by keyboard, in light and dark and in right to left. Other browsers are likely to work and are not yet held to it. If something behaves differently in your browser or on your device, open an issue. During the beta that is the most useful thing you can send.',
    links: [{ label: 'Open an issue', href: ISSUES }],
  },
  {
    id: 'screen-readers',
    title: 'Screen readers hear what is drawn',
    status: 'limit',
    kind: 'limit',
    area: 'viewer',
    description:
      'The viewer and the editor name what they show and say what they do to a screen reader, and every page of the examples passes automated accessibility checks. They have not been tried with every screen reader, so tell us where one stumbles.',
    links: [{ label: 'Open an issue', href: ISSUES }],
  },
  {
    id: 'runtimes',
    title: 'Node 22 or later, or Bun',
    status: 'limit',
    kind: 'limit',
    area: 'engine',
    description:
      'The command line and the server entries run on Node 22 or later and on Bun. On an older Node, upgrade first.',
  },
  {
    id: 'markdown-hosts',
    title: 'The Markdown plugin is used with Fumadocs and Astro',
    status: 'limit',
    kind: 'limit',
    area: 'formats',
    description:
      'The Markdown plugin is used by this site with Fumadocs and is tested with Astro. Docusaurus and plain unified take the same plugin. If yours does something different there, open an issue.',
    links: [{ label: 'Open an issue', href: ISSUES }],
  },
  {
    id: 'mermaid-types',
    title: 'Gantt, pie and other Mermaid types are not drawn',
    status: 'limit',
    kind: 'limit',
    area: 'formats',
    description:
      'Gantt, pie and the other Mermaid types not listed on What Drawsmith is are recognised by their header and not drawn yet. The result says `unsupported` and names the type, so a page can show the text or a note in its place.',
    links: [{ label: 'What Drawsmith is', href: '/docs' }],
  },
  {
    id: 'mermaid-warnings',
    title: 'What the document cannot hold becomes a warning',
    status: 'limit',
    kind: 'limit',
    area: 'formats',
    description:
      'What Mermaid allows and the document cannot hold becomes a warning with a code and a line and column, and is left out of the drawing. Read the warnings to see what was dropped.',
  },
  {
    id: 'cjk-fonts',
    title: 'Chinese, Japanese and Korean need a font for server PNG',
    status: 'limit',
    kind: 'limit',
    area: 'export',
    description:
      'Chinese, Japanese and Korean text has no bundled font, so in a PNG drawn on a server it needs a font given (`fallbackFonts`, or `--fallback-font` on the command line). In a browser the page’s fonts draw it.',
  },
  {
    id: 'emoji-outlines',
    title: 'Colour emoji are outlines in a PNG',
    status: 'limit',
    kind: 'limit',
    area: 'export',
    description:
      'Colour emoji come out as outlines in a PNG. On the page and in SVG they are drawn by the browser in colour.',
  },
  {
    id: 'variable-fonts',
    title: 'Server PNG draws a variable font at one weight',
    status: 'limit',
    kind: 'limit',
    area: 'export',
    description:
      'In a PNG drawn on a server, a variable font is drawn at its default weight, so each weight needs a static file of its own. The command line’s `font add` can write those files for you.',
  },
  {
    id: 'font-per-script',
    title: 'A font split by script draws one script in server PNG',
    status: 'limit',
    kind: 'limit',
    area: 'export',
    description:
      'In a PNG drawn on a server, a family shipped as one file per script draws only one of its scripts and falls back for the others. Give a file that holds every script you need, or a fallback font for the rest.',
  },
  {
    id: 'arabic-digits',
    title: 'Digits in Arabic lines are a little wider in server PNG',
    status: 'limit',
    kind: 'limit',
    area: 'export',
    description:
      'Digits inside Arabic lines are set slightly wider in a server PNG than in Chrome. The difference is a fraction of a digit and never moves a line.',
  },
  {
    id: 'png-bytes',
    title: 'Same PNG bytes on one kind of machine',
    status: 'limit',
    kind: 'limit',
    area: 'export',
    description:
      'The same input gives the same PNG bytes on one kind of machine. The same bytes on every kind of machine are not promised, so compare pictures by their pixels, not their bytes, across machines.',
  },
  {
    id: 'tidy-after-layout',
    title: 'Tidy up may move a fresh layout a few units',
    status: 'limit',
    kind: 'limit',
    area: 'engine',
    description:
      'A fresh layout is not always where Tidy up would leave it: Tidy up straightens the few units the layout engine leaves nodes out of line.',
  },
  {
    id: 'automatic-lines',
    title: 'Automatic lines are routed again when a document opens',
    status: 'limit',
    kind: 'limit',
    area: 'editor',
    description:
      'Bends, ends and label places you set by hand are saved in the document and come back exactly. A line left automatic is routed when the document opens, so it may take a slightly different path than it had on screen when you saved. Set a line’s bends by hand where its exact path matters.',
  },
  {
    id: 'er-arriving',
    title: 'ER diagrams arriving as text move a few boxes twice',
    status: 'limit',
    kind: 'limit',
    area: 'viewer',
    description:
      'ER diagrams that name their entities before filling them in move a few boxes more than once while the text arrives. Once the text has arrived the drawing holds still.',
  },
  {
    id: 'touch-modifiers',
    title: 'Shift, Alt and Cmd have no finger equivalent',
    status: 'limit',
    kind: 'limit',
    area: 'editor',
    description:
      'Shift, Alt and Cmd have no equivalent for a finger. On a phone or a tablet, what they change while dragging (one axis, copies, snapping off) is out of reach, and the rest works by touch.',
  },
  {
    id: 'vite-dev-server',
    title: 'Vite’s dev server needs two lines for the layout worker',
    status: 'limit',
    kind: 'limit',
    area: 'engine',
    description:
      'Without the two `optimizeDeps` lines in Vite’s dev server, layout runs on the main thread. It still works. Install shows the two lines to add.',
    links: [{ label: 'Install', href: '/docs/start/install' }],
  },
  {
    id: 'large-drag',
    title: 'Dragging at 2,000 nodes fitted can drop to 30 frames',
    status: 'limit',
    kind: 'limit',
    area: 'editor',
    description:
      'On a very large diagram, around 2,000 nodes, zoomed out until all of it is on screen, dragging can drop from 60 frames a second to about 30 for moments. The engine’s own work still fits in a frame. The time goes to the browser painting that many shapes. Zoomed in, where less is on screen, dragging stays smooth.',
  },

  /* ------------------------------------------------------ planned */
  {
    id: 'vue',
    title: 'Vue',
    status: 'planned',
    kind: 'feature',
    area: 'frameworks',
    description:
      'The viewer and the editor as Vue components. The engine and the editing session already have no React in them, so a Vue page would draw and edit the same documents with the same keys and the same results.',
  },
  {
    id: 'svelte',
    title: 'Svelte',
    status: 'planned',
    kind: 'feature',
    area: 'frameworks',
    description:
      'The viewer and the editor as Svelte components, over the same engine and editing session as the React ones.',
  },
  {
    id: 'web-component',
    title: 'A web component',
    status: 'planned',
    kind: 'feature',
    area: 'frameworks',
    description:
      'A diagram as one custom element, for any page or framework. Until then a page without React can draw with `renderDiagram` and put the SVG string in the page.',
  },
  {
    id: 'family-trees',
    title: 'Family trees',
    status: 'considered',
    kind: 'feature',
    area: 'engine',
    description:
      'Family trees, with couples and their children, laid out as a family tree is read. Until then an org chart draws one parent to each child.',
  },
  {
    id: 'fault-trees',
    title: 'Fault trees',
    status: 'considered',
    kind: 'feature',
    area: 'engine',
    description:
      'Fault trees, with AND and OR gates as shapes and a layout that keeps each gate above what feeds it.',
  },
  {
    id: 'swimlanes',
    title: 'Swimlanes that keep their steps',
    status: 'considered',
    kind: 'feature',
    area: 'engine',
    description:
      'Swimlanes that keep their steps in their lanes as the diagram changes, in a fresh layout and while you edit. Until then frames hold steps together without lanes of their own.',
  },
  {
    id: 'rich-text',
    title: 'Rich text in labels',
    status: 'planned',
    kind: 'feature',
    area: 'engine',
    description:
      'Bold, italic, code and links inside one label. Until then a whole label takes one weight and one style.',
  },
  {
    id: 'layers',
    title: 'Layers',
    status: 'planned',
    kind: 'feature',
    area: 'editor',
    description:
      'Layers in the document, to show and hide parts of a diagram together. Until then elements can be hidden one by one from the element list.',
  },
  {
    id: 'pages',
    title: 'Pages',
    status: 'planned',
    kind: 'feature',
    area: 'engine',
    description:
      'Several diagrams in one document, as pages. Until then keep one document for each diagram.',
  },
  {
    id: 'rotation',
    title: 'Rotation and flips',
    status: 'planned',
    kind: 'feature',
    area: 'engine',
    description:
      'Shapes turned by any angle and flipped, in the document and in every drawing of it.',
  },
  {
    id: 'shadow-opacity',
    title: 'Shadow and opacity',
    status: 'planned',
    kind: 'feature',
    area: 'engine',
    description:
      'A shadow and an opacity on shapes and lines, as part of their style, in a release after this one.',
  },
  {
    id: 'plantuml',
    title: 'Reading PlantUML',
    status: 'planned',
    kind: 'feature',
    area: 'formats',
    description:
      'PlantUML text read into a document, as Mermaid and draw.io files are today, so diagrams you already keep in PlantUML open in the editor.',
  },
  {
    id: 'mermaid-format',
    title: 'Tidying and colouring Mermaid text',
    status: 'considered',
    kind: 'improvement',
    area: 'formats',
    description:
      'Mermaid text tidied and coloured as a formatter would, for a page that shows the text beside the drawing.',
  },
  {
    id: 'pdf',
    title: 'PDF',
    status: 'planned',
    kind: 'feature',
    area: 'export',
    description:
      'Export to PDF, beside SVG and PNG. Until then a browser can print the SVG to PDF.',
  },
  {
    id: 'drawio-write',
    title: 'Writing draw.io files',
    status: 'planned',
    kind: 'feature',
    area: 'formats',
    description:
      'Saving a document as a draw.io file. Draw.io files open in Drawsmith today. Writing them back will let a diagram go both ways.',
  },
  {
    id: 'rotate-handle',
    title: 'Rotating shapes by a handle',
    status: 'considered',
    kind: 'feature',
    area: 'editor',
    description:
      'A handle that turns the selected shapes, as a behaviour a host turns on, so editors that do not want it never show it.',
  },
  {
    id: 'guide-lines',
    title: 'Guide lines, checked in every case',
    status: 'planned',
    kind: 'improvement',
    area: 'editor',
    description:
      'The guide and helper lines that appear while you drag, resize and place an element, gone through case by case: edges and centres against other elements, equal gaps, frames and what is inside them, sizes while resizing, a line’s end along a side, placing a new shape and touch, zoomed in and out, right to left and inside a group. It comes with snapping as an option an application can turn off or tune.',
  },
  {
    id: 'editor-icons',
    title: 'Icons in the ready-made editor',
    status: 'planned',
    kind: 'improvement',
    area: 'editor',
    description:
      'Picking an icon for a node from a picker that shows each icon and can be searched, an icon node on the shape rail, and the built-in icons on from the start in the ready-made editor. Today the inspector lists the names of the icon sets you give the editor, and shows no icon field when you give none.',
  },
  {
    id: 'own-plugins',
    title: 'Plugins of your own',
    status: 'planned',
    kind: 'feature',
    area: 'editor',
    description:
      'A documented way to add behaviours of your own to the editor: gestures of your own, and rules that adjust a drag such as keeping boxes apart, through the same doors the built-in ones use, with a guide to writing and sharing one. Today a behaviour of your own is an extension you pass to the editor, which can listen to what happens and run commands.',
  },
  {
    id: 'behaviours-you-choose',
    title: 'Choosing which built-in behaviours load',
    status: 'considered',
    kind: 'improvement',
    area: 'editor',
    description:
      'The editor’s built-in behaviours, such as snapping and resizing, as a default set you can change, so a page ships only the ones it keeps. Today each can be switched off and its code is still part of the editor.',
  },
  {
    id: 'packs',
    title: 'Packs as packages of their own',
    status: 'planned',
    kind: 'feature',
    area: 'engine',
    description:
      'Shapes, diagram kinds and formats that only some applications need, published as packages you install on their own, with a guide to publishing a pack of your own.',
  },
  {
    id: 'contributing',
    title: 'A guide to contributing',
    status: 'planned',
    kind: 'improvement',
    area: 'docs',
    description:
      'How to set the project up, run its checks, propose a change and add a shape, a diagram kind or a Mermaid type, with issue templates and a place to discuss larger ideas. Until it is here, open an issue on GitHub with what you would like to change.',
  },
  {
    id: 'online-sandbox',
    title: 'Examples in an online sandbox',
    status: 'planned',
    kind: 'improvement',
    area: 'docs',
    description:
      'A button on each page of the examples gallery that opens the example’s code in an online sandbox, ready to change and run. Until it is here, every example’s code is shown on its page and on GitHub.',
  },
  {
    id: 'charts',
    title: 'Charts from Mermaid',
    status: 'considered',
    kind: 'feature',
    area: 'formats',
    description:
      'Gantt, pie, quadrant, XY and Sankey charts draw quantities on axes or as areas, which is a different job from boxes and lines. They may come in a later release. Today their Mermaid text is recognised and reported as not drawn.',
  },
  {
    id: 'venn',
    title: 'Venn diagrams',
    status: 'considered',
    kind: 'feature',
    area: 'engine',
    description:
      'Sets drawn as overlapping regions, with a label for each overlap. They may come in a later release.',
  },
  {
    id: 'freehand',
    title: 'Freehand drawing',
    status: 'considered',
    kind: 'feature',
    area: 'editor',
    description:
      'Drawing by hand on the canvas, as a behaviour a host turns on.',
  },
  {
    id: 'model-docs',
    title: 'The docs in one file for a model',
    status: 'planned',
    kind: 'feature',
    area: 'assistants',
    description:
      'The docs in a form made for a model to read, in one file. Today a model writes Mermaid or the document as text and the viewer draws it as it arrives, and the document format and the changes a program may make are published as JSON Schema, so a model can be given them as they are.',
  },
  {
    id: 'assistant-skills',
    title: 'Skills for coding assistants',
    status: 'planned',
    kind: 'feature',
    area: 'assistants',
    description:
      'Skills for coding assistants, which teach them the document format and the API, so an assistant in your editor writes Drawsmith code and documents that work. Until they are here, give an assistant the published JSON Schema of the format and these docs.',
  },

  /* --------------------------------------------------------- next */
  {
    id: 'more-docs',
    title: 'More guides and reference pages',
    status: 'next',
    kind: 'improvement',
    area: 'docs',
    description:
      'More of these docs, page by page: a guide for each part of the packages and reference pages for their options. Until a page is here, each package’s README on GitHub says the rest.',
    links: [
      {
        label: 'The packages on GitHub',
        href: `${SITE.repository}/tree/main/packages`,
      },
    ],
  },
];

/** The items of one column, in their order. */
export function itemsIn(status: RoadmapStatus): RoadmapItem[] {
  return ROADMAP.filter(item => item.status === status);
}

/** What is wrong with a list of items, as sentences: an item without a
 *  title, a description, a known status, kind or area, and ids that are
 *  given twice or stand for a column. Empty when the list is sound. */
export function roadmapProblems(items: readonly RoadmapItem[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const columns = new Set(ROADMAP_COLUMNS.map(c => c.id));
  for (const item of items) {
    const name = item.id || '(no id)';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id))
      problems.push(`${name}: the id is not lower case words joined by -`);
    if (seen.has(item.id)) problems.push(`${name}: the id is given twice`);
    if (columns.has(item.id)) problems.push(`${name}: the id names a column`);
    seen.add(item.id);
    if (!item.title.trim()) problems.push(`${name}: no title`);
    if (!item.description.trim()) problems.push(`${name}: no description`);
    if (!(ROADMAP_STATUSES as readonly string[]).includes(item.status))
      problems.push(`${name}: no known status`);
    if (!(ROADMAP_KINDS as readonly string[]).includes(item.kind))
      problems.push(`${name}: no known kind`);
    if (!(ROADMAP_AREAS as readonly string[]).includes(item.area))
      problems.push(`${name}: no known area`);
  }
  return problems;
}
