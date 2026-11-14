// The examples gallery, as data: every example's words, its group, the
// docs that explain it and where its code lives. The live part and its
// files are the docs' own examples (`site/examples`, by name), so the
// gallery runs and shows exactly what the docs do.

/** The groups of the gallery, in the order the page shows them. */
export const GROUPS = [
  {
    id: 'rendering',
    title: 'Rendering',
    intro: 'A diagram in a page, drawn in the browser or before it.',
  },
  {
    id: 'kinds',
    title: 'Diagram kinds',
    intro: 'Each kind from a few lines of Mermaid.',
  },
  {
    id: 'editing',
    title: 'Editing',
    intro: 'People change the diagram by hand.',
  },
  {
    id: 'customising',
    title: 'Making it yours',
    intro: 'Your look, your components, your live state.',
  },
  {
    id: 'workflows',
    title: 'Workflows',
    intro: 'A diagram that runs.',
  },
  {
    id: 'files',
    title: 'Files',
    intro: 'Diagrams from other tools.',
  },
] as const;

/** A group's id. */
export type GroupId = (typeof GROUPS)[number]['id'];

/** One example of the gallery. */
export interface GalleryEntry {
  /** Its address under /examples. */
  name: string;
  group: GroupId;
  title: string;
  /** One sentence: what it proves. */
  proves: string;
  /** What to try on its page, in a sentence or two. */
  tryThis: string;
  /** The docs' example it runs and shows (`EXAMPLES` in `site/examples`). */
  example: string;
  /** The docs pages that explain it, its use case first, by address:
   *  their titles come from the pages themselves. */
  docs: string[];
  /** The path of its code in the repository, a folder or a file. */
  github: string;
}

/** Every example, in the order of the page. */
export const GALLERY: GalleryEntry[] = [
  {
    name: 'in-a-page',
    group: 'rendering',
    title: 'A diagram in a page',
    proves: 'Mermaid in, a diagram out that pans, zooms and walks by keys.',
    tryThis:
      'Drag to pan. Pinch, or hold Ctrl and scroll, to zoom. Press Tab to reach the drawing, then the arrow keys to walk from box to box.',
    example: 'first-diagram',
    docs: ['/docs/use-cases/react-app', '/docs/packages/react/diagram'],
    github: 'site/examples/first-diagram.tsx',
  },
  {
    name: 'on-a-server',
    group: 'rendering',
    title: 'Drawn on the server',
    proves: 'The HTML arrives with the diagram already drawn in it.',
    tryThis:
      'This diagram was drawn when the page was built. View the page source and the SVG is there, before any script runs.',
    example: 'server-diagram',
    docs: ['/docs/use-cases/on-a-server', '/docs/packages/react/server'],
    github: 'site/examples/server-diagram.tsx',
  },
  {
    name: 'no-script',
    group: 'rendering',
    title: 'No script at all',
    proves: 'Plain markup that shows the same picture with JavaScript off.',
    tryThis:
      'Turn scripts off in your browser and load this page again. The diagram is still here, because nothing runs for it.',
    example: 'static-diagram',
    docs: ['/docs/use-cases/on-a-server', '/docs/packages/react/server'],
    github: 'site/examples/static-diagram.tsx',
  },
  {
    name: 'from-a-model',
    group: 'rendering',
    title: 'Text from a model, as it arrives',
    proves: 'A reply is drawn while it is still being written.',
    tryThis:
      'Watch the boxes arrive with the text, each staying where it first appeared. Press Write it again to replay the reply.',
    example: 'arriving-text',
    docs: ['/docs/use-cases/from-a-model', '/docs/packages/react/streaming'],
    github: 'site/examples/arriving-text.tsx',
  },
  {
    name: 'flowchart',
    group: 'kinds',
    title: 'A flowchart you can edit',
    proves: 'Seven lines of Mermaid become a diagram people can change.',
    tryThis:
      'Drag a box and its lines follow. Double click a box to change its words. Hover a box and drag from a dot on its side to draw a line.',
    example: 'kind-flowchart',
    docs: ['/docs/start/first-diagram', '/docs/packages/core/mermaid'],
    github: 'site/examples/kind-flowchart.tsx',
  },
  {
    name: 'more-kinds',
    group: 'kinds',
    title: 'Sequence, class, database and more',
    proves: 'One viewer draws every kind the Mermaid header names.',
    tryThis:
      'Switch between the kinds: a sign in as a sequence, an order as classes and as a database schema, its states, a mind map and an architecture with icons.',
    example: 'more-kinds',
    docs: ['/docs/packages/core/mermaid', '/docs/packages/core/mind-maps'],
    github: 'site/examples/more-kinds.tsx',
  },
  {
    name: 'ready-made-editor',
    group: 'editing',
    title: 'The ready-made editor',
    proves: 'A whole editor in one element, every region yours to replace.',
    tryThis:
      'Add a shape from the rail, restyle it in the inspector, find it in the element list and export the diagram from the bar.',
    example: 'whole-editor',
    docs: ['/docs/use-cases/ready-made-editor', '/docs/packages/editor'],
    github: 'site/examples/whole-editor.tsx',
  },
  {
    name: 'own-editor',
    group: 'editing',
    title: 'An editor from the hooks',
    proves: 'Controls of your own, built only from the public hooks.',
    tryThis:
      'Every control above the canvas is a hook. Add a step, select a box and colour it rose, then undo, redo and zoom. Read only turns them off.',
    example: 'own-editor',
    docs: ['/docs/use-cases/own-editor', '/docs/packages/react-edit/hooks'],
    github: 'site/examples/own-editor.tsx',
  },
  {
    name: 'floating-parts',
    group: 'editing',
    title: 'Floating toolbar and hover card',
    proves: 'Actions above the selection and a card beside what you point at.',
    tryThis:
      'Select a box and a bar of actions floats above it. Rest the pointer on another and a card appears beside it.',
    example: 'floating-editor',
    docs: [
      '/docs/packages/editor/floating',
      '/docs/packages/react-edit/floating-parts',
    ],
    github: 'site/examples/floating-editor.tsx',
  },
  {
    name: 'connected-copy',
    group: 'editing',
    title: 'The connected copy',
    proves: 'A click on a side adds the next box, connected and named.',
    tryThis:
      'Hover a box and click a dot on one of its sides. A copy appears beyond that side, connected, with its words ready to type.',
    example: 'connected-copy',
    docs: [
      '/docs/packages/react-edit/behaviours',
      '/docs/use-cases/workflows/adding-steps',
    ],
    github: 'site/examples/connected-copy.tsx',
  },
  {
    name: 'what-people-may-do',
    group: 'editing',
    title: 'What people may do',
    proves: 'A rule refuses a line and says why, and deleting is turned off.',
    tryThis:
      'Drag a new line from Order placed, or one into Cart. It is drawn refused, with the reason under it. Delete does nothing here.',
    example: 'connection-rule',
    docs: ['/docs/use-cases/read-only', '/docs/packages/react-edit/policy'],
    github: 'site/examples/connection-rule.tsx',
  },
  {
    name: 'themes',
    group: 'customising',
    title: 'Themes of your own',
    proves: 'One diagram in three brands, each in light and dark.',
    tryThis:
      'Switch between the themes, then switch the page between light and dark at the top.',
    example: 'theme-switch',
    docs: ['/docs/use-cases/brand', '/docs/packages/core/themes'],
    github: 'site/examples/theme-switch.tsx',
  },
  {
    name: 'node-cards',
    group: 'customising',
    title: 'Nodes as your own components',
    proves:
      'Each box drawn by a React component, the lines still the engine’s.',
    tryThis:
      'Each person is a card from a component of the page. Pan and zoom: the cards move with the drawing.',
    example: 'node-cards',
    docs: ['/docs/packages/react/content', '/docs/use-cases/own-shapes'],
    github: 'site/examples/node-cards.tsx',
  },
  {
    name: 'live-state',
    group: 'customising',
    title: 'Live state on the drawing',
    proves: 'Marks show what is running, with no layout and no redraw.',
    tryThis:
      'Press Run it. Each step lights up as it runs and its lines flow when it is done.',
    example: 'walk-the-drawing',
    docs: ['/docs/packages/react/marks', '/docs/use-cases/workflows/live-run'],
    github: 'site/examples/walk-the-drawing.tsx',
  },
  {
    name: 'workflow-builder',
    group: 'workflows',
    title: 'A workflow builder',
    proves:
      'Step cards, rules for lines, checks and a run played on the drawing.',
    tryThis:
      'Press Run to play the workflow step by step. Select a step and add the next one from the button below it, or drag a line between steps.',
    example: 'workflow-builder',
    docs: ['/docs/use-cases/workflows', '/docs/use-cases/workflows/run'],
    github: 'examples/workflow',
  },
  {
    name: 'drawio',
    group: 'files',
    title: 'A draw.io file, opened',
    proves: 'A draw.io file becomes a document, every box where it was drawn.',
    tryThis:
      'The file was read when the page was built. Move its boxes, change its words, or read the file itself in the code.',
    example: 'drawio-file',
    docs: ['/docs/use-cases/files', '/docs/packages/core/drawio'],
    github: 'site/examples/drawio-file.tsx',
  },
];

/** One example by its address, or undefined. */
export function galleryEntry(name: string): GalleryEntry | undefined {
  return GALLERY.find(entry => entry.name === name);
}

/** The examples of one group, in order. */
export function galleryGroup(group: GroupId): GalleryEntry[] {
  return GALLERY.filter(entry => entry.group === group);
}
