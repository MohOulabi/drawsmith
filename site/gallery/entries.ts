// The examples gallery, as data: every example's words, its group, the
// docs that explain it and where its code lives. The live part and its
// files are the docs' own examples (`site/examples`, by name), so the
// gallery runs and shows exactly what the docs do.

/** The groups of the gallery, in the order the page shows them. */
export const GROUPS = [
  {
    id: 'apps',
    title: 'Whole apps',
    intro: 'Products built on the library, each with a look of its own.',
  },
  {
    id: 'customising',
    title: 'Making it yours',
    intro: 'Your look, your components, your live state.',
  },
  {
    id: 'rendering',
    title: 'Drawing',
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
  /** The docs' example it runs and shows (`EXAMPLES` in `site/examples`),
   *  for every entry but one that is a whole app. */
  example?: string;
  /** A whole app of the repository's examples, built with the site and
   *  run on its page in a frame, or opened from it on a page of its own,
   *  in place of a docs' example. */
  app?: GalleryApp;
  /** The docs pages that explain it, its use case first, by address:
   *  their titles come from the pages themselves. */
  docs: string[];
  /** The path of its code in the repository, a folder or a file. */
  github: string;
}

/** A whole app shown by the gallery: where the site serves it, built
 *  from its folder when the site is built, and the files shown as its
 *  code, by their paths in the repository. */
export interface GalleryApp {
  /** Its address on the site, ending in a slash. */
  path: string;
  /** Its folder in the repository. */
  folder: string;
  /** A view within an app shared by several examples. */
  view?: string;
  /** The files shown behind Show code, by their paths in the folder. */
  files: string[];
  /** True for an app that fills a window: its page shows a picture of
   *  it with a link, and it opens on a page of its own, in no frame. */
  page?: boolean;
  /** What its address ends with when its picture is taken, for an app
   *  that would otherwise change while it is pictured. */
  pictured?: string;
}

/** Build and serve each app once, even when several cards open it. */
export function galleryApps(): GalleryApp[] {
  const apps = new Map<string, GalleryApp>();
  for (const { app } of GALLERY) {
    if (app) apps.set(app.path, app);
  }
  return [...apps.values()];
}

function pulse(view: string, source = view): GalleryApp {
  return {
    folder: 'examples/pulse',
    path: '/pulse/',
    view,
    files: [
      `src/${source}.ts`,
      `src/${source}-page.ts`,
      ...(view === 'sequencer' ? ['src/audio.ts'] : []),
      'src/drawing.ts',
      'src/page.ts',
      'src/main.ts',
      'src/style.css',
      'index.html',
    ],
  };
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
    docs: ['/docs/guides/diagram', '/docs/guides/diagram'],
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
    docs: ['/docs/guides/server', '/docs/guides/server'],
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
    docs: ['/docs/guides/server', '/docs/guides/server'],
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
    docs: ['/docs/guides/model-output', '/docs/guides/model-output'],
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
    docs: ['/docs/learn/show-a-diagram', '/docs/reference/format-mermaid'],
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
    docs: ['/docs/reference/format-mermaid', '/docs/guides/mind-maps'],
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
    docs: ['/docs/guides/ready-made-editor', '/docs/guides/editor-panels'],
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
    docs: ['/docs/guides/own-editor', '/docs/reference/react-edit/hooks'],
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
    docs: ['/docs/guides/floating'],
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
    docs: ['/docs/guides/extensions', '/docs/guides/workflow-steps'],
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
    docs: ['/docs/guides/permissions'],
    github: 'site/examples/connection-rule.tsx',
  },
  {
    name: 'looks',
    group: 'customising',
    title: 'Six looks, one library',
    proves:
      'The same three diagrams in six design languages, each made from a theme, shapes and a stylesheet.',
    tryThis:
      'Pick a look and the order flow, the checkout and the shop are drawn again in it. Its own files are in the code below, ready to copy. Switch the page between light and dark at the top: four looks follow it, and Blueprint and Terminal keep their own ground.',
    example: 'looks',
    docs: [
      '/docs/guides/theme',
      '/docs/guides/custom-shapes',
      '/docs/guides/fonts',
    ],
    github: 'site/examples/looks',
  },
  {
    name: 'themes',
    group: 'customising',
    title: 'Themes of your own',
    proves: 'One diagram in three brands, each in light and dark.',
    tryThis:
      'Switch between the themes, then switch the page between light and dark at the top.',
    example: 'theme-switch',
    docs: ['/docs/guides/theme'],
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
    docs: ['/docs/guides/custom-nodes', '/docs/guides/custom-shapes'],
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
    docs: ['/docs/guides/live-status', '/docs/guides/workflow-live'],
    github: 'site/examples/walk-the-drawing.tsx',
  },
  {
    name: 'workflow-builder',
    group: 'workflows',
    title: 'A workflow builder',
    proves:
      'Step cards, rules for lines, checks and a run played on the drawing.',
    tryThis:
      'Press Run under the canvas to play the workflow step by step. Select a step and add the next one from the button below it, or change its settings under the canvas.',
    example: 'workflow-live',
    docs: ['/docs/guides/workflow-builder', '/docs/guides/workflow-run'],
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
    docs: ['/docs/guides/files', '/docs/reference/format-drawio-read'],
    github: 'site/examples/drawio-file.tsx',
  },
  {
    name: 'branches',
    group: 'apps',
    title: 'A mind map in bloom',
    proves:
      'A Mermaid mind map grows petals, leaves and curved branches with a scene transform.',
    tryThis:
      'Select a label and rename it. Rotate the colours to give each branch a different tint.',
    app: pulse('branches', 'garden'),
    docs: ['/docs/guides/mind-maps', '/docs/guides/extensions'],
    github: 'examples/pulse',
  },
  {
    name: 'sequencer',
    group: 'apps',
    title: 'A playable step sequencer',
    proves:
      'Eighty pads store a beat in a custom diagram kind. Web Audio plays the notes.',
    tryThis:
      'Press Play and switch pads on and off. Change the tempo or clear the pattern and write your own.',
    app: pulse('sequencer'),
    docs: ['/docs/guides/kinds', '/docs/guides/kind-look'],
    github: 'examples/pulse',
  },
  {
    name: 'metro',
    group: 'apps',
    title: 'A metro map',
    proves: 'Five lines share the same station nodes wherever they meet.',
    tryThis:
      'Choose a line to see its stops. Press Central twice to switch between the two lines that meet there.',
    app: pulse('metro'),
    docs: ['/docs/guides/kinds', '/docs/guides/kind-adding'],
    github: 'examples/pulse',
  },
  {
    name: 'milestones',
    group: 'apps',
    title: 'A project in four weeks',
    proves:
      'A custom milestone shape draws a project timeline with an icon for each stage.',
    tryThis:
      'Select a milestone to read its task or step through the project one week at a time.',
    app: pulse('milestones'),
    docs: ['/docs/guides/kinds', '/docs/guides/kind-look'],
    github: 'examples/pulse',
  },
  {
    name: 'wall',
    group: 'apps',
    title: 'A wall of front end patterns',
    proves:
      'Fifteen diagrams written once as data, drawn in four looks and two languages.',
    tryThis:
      'Switch between the four looks and between English and Arabic. Every card is drawn again in the theme you pick. Open any card in the editor to move its boxes, restyle them or export it, then come back to the poster.',
    app: {
      path: '/wall/',
      folder: 'examples/wall',
      files: [
        'src/wall/looks.ts',
        'src/wall/documents.ts',
        'src/wall/cards.ts',
        'src/wall/fonts.ts',
        'src/poster/app.tsx',
        'src/poster/words.ts',
        'src/poster/poster.css',
        'src/editor/page.tsx',
      ],
    },
    docs: [
      '/docs/guides/theme',
      '/docs/guides/fonts',
      '/docs/guides/rtl',
      '/docs/guides/ready-made-editor',
    ],
    github: 'examples/wall',
  },
  {
    name: 'switchyard',
    group: 'apps',
    title: 'Switchyard, a Git playground',
    proves:
      'A Git history drawn as a diagram, with a track for each branch and a preview of how the commits move.',
    tryThis:
      'Drag the feat/search tip to main and preview a merge. Select the new commit to inspect its parents. Right-click a commit for more actions, or open Storefront search to choose another scenario.',
    app: {
      path: '/switchyard/',
      folder: 'examples/switchyard',
      page: true,
      files: [
        'src/app.tsx',
        'src/actions.ts',
        'src/choose-action.tsx',
        'src/commit-actions.tsx',
        'src/commit-text.ts',
        'src/feedback.tsx',
        'src/git-log.ts',
        'src/inspection.ts',
        'src/drag.tsx',
        'src/node-motion.ts',
        'src/history-tree.tsx',
        'src/interactions.css',
        'src/feedback.css',
        'src/history.ts',
        'src/graph.ts',
        'src/controls.tsx',
        'src/commit-list.tsx',
        'src/scenarios.ts',
        'src/pickers.tsx',
        'src/view-options.tsx',
        'src/main.tsx',
        'src/style.css',
        'src/panel.css',
        'src/responsive.css',
      ],
    },
    docs: [
      '/docs/guides/custom-nodes',
      '/docs/guides/editor-uisdk',
      '/docs/guides/diagram',
    ],
    github: 'examples/switchyard',
  },
  {
    name: 'atlas',
    group: 'apps',
    title: 'Atlas, a live system map',
    proves:
      'Forty seven services in frames by team or by zone, with live figures on every card and health drawn as marks.',
    tryThis:
      'Search for a service, press a card to read its details, then show what an outage there would reach. Switch between the three views, and save the map as SVG or PNG.',
    app: {
      path: '/atlas/',
      folder: 'examples/atlas',
      page: true,
      pictured: '?feed=held',
      files: [
        'src/app.tsx',
        'src/map/document.ts',
        'src/map/layout.ts',
        'src/map/card.tsx',
        'src/map/marks.ts',
        'src/map/shapes.ts',
        'src/map/theme.ts',
        'src/map/views.ts',
        'src/map/export.ts',
        'src/ui/overview.tsx',
        'src/data/health.ts',
      ],
    },
    docs: [
      '/docs/guides/custom-nodes',
      '/docs/guides/custom-layout',
      '/docs/guides/live-status',
      '/docs/guides/large-diagrams',
    ],
    github: 'examples/atlas',
  },
  {
    name: 'spindle',
    group: 'apps',
    title: 'Spindle, workflow automation',
    proves:
      'A workflow product of its own: step cards, typed lines, runs that take real time and a log of every step run.',
    tryThis:
      'Press Run and watch the steps light up in turn. Open the run log to read each step, with what went in, what came out and how many tries it took. Make a step fail, or approve the one that waits for a person.',
    app: {
      path: '/spindle/',
      folder: 'examples/automations',
      page: true,
      files: [
        'src/ui/app.tsx',
        'src/ui/step-card.tsx',
        'src/ui/run-log.tsx',
        'src/ui/inspector.tsx',
        'src/ui/canvas-theme.ts',
        'src/flow/step-types.ts',
        'src/flow/handlers.ts',
        'src/flow/runs.ts',
        'src/flow/workflows.ts',
      ],
    },
    docs: [
      '/docs/guides/workflow-builder',
      '/docs/guides/workflow-steps',
      '/docs/guides/workflow-run',
      '/docs/guides/workflow-live',
    ],
    github: 'examples/automations',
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
