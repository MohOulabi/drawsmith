/*
 * Every docs address that is no longer a page, and where it went: one
 * table, the only way an old address is kept. Each line becomes a small
 * page at the old address (`app/docs/[[...slug]]/page.tsx`) that sends
 * the reader on at once, by script and, with scripts off, by a refresh,
 * and the old anchor goes with them: `#props` on the old page lands on
 * `#props` on the new one, unless the line says where that anchor went.
 * The site's check opens each one. A link inside the site never goes
 * through one of these: it names the new address.
 *
 * When a page moves, add its line here. When two pages become one, point
 * the old one's line, and every line that led to it, at the page that
 * holds it now, with `anchors` for the headings that changed their ids.
 */

/** Where the anchors of an old reference page went, worked out from the
 *  reference itself when the site is built: `entries` are the entry
 *  points whose names the old page listed (each kept its anchor
 *  `api-<name>`), `props` the tables of props it had by their id with the
 *  type each listed, and `more` any other old anchor, to a name or an
 *  address. */
export interface OldReferenceAnchors {
  entries: readonly string[];
  props?: Readonly<Record<string, string>>;
  more?: Readonly<Record<string, string>>;
}

/** One old address. */
export interface MovedAddress {
  /** The old address, with no anchor. */
  from: string;
  /** Where it is now, with an anchor when the old page became one part of
   *  another. An old anchor nothing else names is kept when `to` has
   *  none, and dropped when it has one. */
  to: string;
  /** Old anchors that are elsewhere now, each to an address, or to
   *  `#id` on the page `to` names. */
  anchors?: Readonly<Record<string, string>>;
  /** Old anchors of a page that moved into the reference. */
  reference?: OldReferenceAnchors;
  /** Old anchors of a page that became columns of the roadmap: each
   *  item of these columns kept an anchor of its id. */
  roadmap?: readonly string[];
}

/** Where the anchors of the old page on icons in nodes went. */
const ICONS_IN_NODES = {
  'where-the-icon-stands': '#where-the-icon-stands-its-size-and-colour',
  'size-colour-and-gap': '#where-the-icon-stands-its-size-and-colour',
  'a-node-that-is-its-icon': '#steps',
  'which-shapes-draw-an-icon': '#what-this-does-not-do',
  'when-an-icon-is-not-drawn': '#if-it-does-not-work',
} as const;

/** Where the anchors of the old pages on reading and writing a format
 *  went, when the pages became reference pages. */
const FORMAT_ANCHORS = {
  'in-the-editor': '/docs/guides/files#options',
  'on-the-command-line': '/docs/guides/cli#convert-between-formats',
  'from-the-command-line': '/docs/guides/cli#convert-between-formats',
  'where-to-go-next': '/docs/guides/files',
} as const;

/** Where the anchors of the old page on writing draw.io files went. */
const DRAWIO_WRITE_ANCHORS = {
  ...FORMAT_ANCHORS,
  'in-the-editor': '/docs/guides/editor-export',
} as const;

/** Where the anchors of the old page on SVG and PNG pictures went. */
const EXPORT_PICTURES_ANCHORS = {
  'what-you-get': '#the-example',
  'packages-you-need': '#install',
  'make-it-yours': '#options',
  examples: '#the-example',
} as const;

/** Where the anchors of the old guide to the export package went. */
const EXPORT_HUB_ANCHORS = {
  'when-you-need-it': '/docs/guides/export-browser#install',
  'entry-points': '/docs/reference/export#entry-points',
  'use-cases-that-use-it': '/docs/guides/export-browser',
} as const;

/** Where the anchors of the old page on what a picture keeps went. */
const FIDELITY_ANCHORS = {
  'the-three-that-survive': '#a-look-that-survives',
  'a-theme': '#a-look-that-survives',
  'a-shape-of-your-own': '#a-look-that-survives',
  transformscene: '#a-look-that-survives',
  'the-two-that-do-not': '#a-look-that-stays-behind',
  'a-stylesheet-of-your-page': '#a-look-that-stays-behind',
  'react-content': '#a-look-that-stays-behind',
  'give-your-shapes-to-the-command-line':
    '/docs/guides/cli#draw-your-own-shapes',
  'what-it-does-not-do': '#a-look-that-stays-behind',
} as const;

/** Where the anchors of the old page on the editor's icons went. */
const EDITOR_ICONS = {
  'what-is-there-with-no-setup': '#steps',
  'the-icons-settings': '#where-the-icon-stands-its-size-and-colour',
  'which-shapes-are-offered-an-icon': '#what-this-does-not-do',
  'the-picker': '#steps',
  'your-own-sets-or-none': '#no-icons-at-all',
  'an-icon-a-person-brings': '#an-icon-that-travels-with-the-document',
  'kept-in-the-document': '#an-icon-that-travels-with-the-document',
  'its-colours': '#an-icon-that-travels-with-the-document',
} as const;

/** Where the anchors of the old page of packages and entry points went. */
const OLD_PACKAGES_PAGE = {
  'entry-points-and-size-budgets': '/docs/reference',
  'drawsmith-core': '/docs/reference/core#entry-points',
  'drawsmith-react': '/docs/reference/react#entry-points',
  'drawsmith-dom': '/docs/reference/dom#entry-points',
  'drawsmith-workflow': '/docs/reference/workflow#entry-points',
  'drawsmith-markdown': '/docs/reference/markdown#entry-points',
  'drawsmith-export': '/docs/reference/export#entry-points',
  'drawsmith-cli': '/docs/reference/cli#entry-points',
  'drawsmith-icons': '/docs/reference/icons#entry-points',
} as const;

/** Every old address, in the order the pages were moved. */
export const MOVED: readonly MovedAddress[] = [
  // Pages moved whole into the four areas, every anchor kept.
  { from: '/docs/start/ai', to: '/docs/learn/ai' },
  {
    from: '/docs/start/install',
    to: '/docs/learn/show-a-diagram',
    anchors: {
      vite: '/docs/learn/show-a-diagram',
      'draw-on-a-server-or-in-a-build-step': '/docs/guides/server',
      'the-packages': '/docs/learn/how-it-works#the-packages',
    },
  },
  { from: '/docs/start/first-diagram', to: '/docs/guides/server' },
  { from: '/docs/start/formats', to: '/docs/learn/formats' },
  { from: '/docs/start/compatibility', to: '/docs/learn/stability' },
  { from: '/docs/use-cases', to: '/docs#find-your-task' },
  {
    from: '/docs/packages/core',
    to: '/docs/learn/how-it-works',
    anchors: { 'entry-points': '/docs/reference' },
  },
  { from: '/docs/packages/core/document', to: '/docs/learn/document' },
  { from: '/docs/packages/react-edit', to: '/docs/learn/editing-model' },
  { from: '/docs/packages/react/diagram', to: '/docs/guides/diagram' },
  { from: '/docs/use-cases/react-app', to: '/docs/guides/diagram' },
  { from: '/docs/packages/react', to: '/docs/guides/diagram' },
  { from: '/docs/use-cases/on-a-server', to: '/docs/guides/server' },
  { from: '/docs/packages/react/server', to: '/docs/guides/server' },
  { from: '/docs/packages/core/svg-string', to: '/docs/guides/server' },
  { from: '/docs/use-cases/from-a-model', to: '/docs/guides/model-output' },
  { from: '/docs/packages/react/streaming', to: '/docs/guides/model-output' },
  { from: '/docs/use-cases/markdown', to: '/docs/guides/markdown' },
  { from: '/docs/packages/markdown', to: '/docs/guides/markdown' },
  {
    from: '/docs/packages/markdown/plugins',
    to: '/docs/guides/markdown',
  },
  {
    from: '/docs/packages/markdown/frameworks',
    to: '/docs/guides/markdown',
  },
  { from: '/docs/packages/react/content', to: '/docs/guides/custom-nodes' },
  { from: '/docs/packages/react/marks', to: '/docs/guides/live-status' },
  {
    from: '/docs/packages/react/large-diagrams',
    to: '/docs/guides/large-diagrams',
  },
  {
    from: '/docs/packages/react/accessibility',
    to: '/docs/guides/accessibility',
  },
  {
    from: '/docs/packages/react-edit/touch',
    to: '/docs/guides/accessibility#on-a-touch-screen',
  },
  {
    from: '/docs/packages/react/own-view',
    to: '/docs/reference/custom-viewer',
  },
  { from: '/docs/packages/core/mind-maps', to: '/docs/guides/mind-maps' },
  {
    from: '/docs/packages/core/sequence-diagrams',
    to: '/docs/guides/sequence-diagrams',
  },
  {
    from: '/docs/packages/core/requirement-diagrams',
    to: '/docs/guides/requirement-diagrams',
  },
  { from: '/docs/packages/core/timelines', to: '/docs/guides/timelines' },
  { from: '/docs/packages/core/journeys', to: '/docs/guides/journeys' },
  {
    from: '/docs/packages/core/kanban-boards',
    to: '/docs/guides/kanban-boards',
  },
  { from: '/docs/packages/core/c4', to: '/docs/guides/c4' },
  { from: '/docs/use-cases/brand', to: '/docs/guides/theme' },
  {
    from: '/docs/packages/react/theming',
    to: '/docs/guides/theme',
    anchors: {
      'choose-where-light-and-dark-come-from':
        '#where-light-and-dark-come-from',
      'text-on-a-palette-colour': '#your-colours-inside-a-theme',
      'the-first-paint-on-a-server': '#the-same-look-everywhere',
      'content-of-your-own-in-the-same-colours': '#the-same-look-everywhere',
      'a-theme-of-your-own': '#steps',
      'change-colours-with-css': '#steps',
    },
  },
  {
    from: '/docs/packages/core/themes',
    to: '/docs/guides/theme',
    anchors: {
      'colours-are-variables': '#steps',
      'a-theme-of-your-own': '#steps',
      'live-states-marks': '#live-states',
      fonts: '/docs/guides/fonts',
    },
  },
  {
    from: '/docs/packages/core/fonts',
    to: '/docs/guides/fonts',
    anchors: { 'a-font-of-your-own': '#steps' },
  },
  { from: '/docs/packages/export/fonts', to: '/docs/guides/fonts' },
  { from: '/docs/packages/icons', to: '/docs/guides/icons' },
  {
    from: '/docs/packages/icons/built-in',
    to: '/docs/guides/icons#only-the-icons-you-use',
  },
  {
    from: '/docs/packages/icons/in-nodes',
    to: '/docs/guides/icons',
    anchors: ICONS_IN_NODES,
  },
  { from: '/docs/packages/icons/own-svg', to: '/docs/guides/icons' },
  {
    from: '/docs/packages/editor/icons',
    to: '/docs/guides/icons',
    anchors: EDITOR_ICONS,
  },
  {
    from: '/docs/packages/icons/iconify',
    to: '/docs/guides/icons#icons-from-iconify',
  },
  {
    from: '/docs/packages/icons/cloud',
    to: '/docs/guides/icons#the-cloud-providers-icons',
  },
  {
    from: '/docs/packages/core/shapes-of-your-own',
    to: '/docs/guides/custom-shapes',
  },
  { from: '/docs/use-cases/own-shapes', to: '/docs/guides/custom-shapes' },
  { from: '/docs/use-cases/rtl', to: '/docs/guides/rtl' },
  {
    from: '/docs/packages/editor/languages',
    to: '/docs/guides/rtl',
  },
  { from: '/docs/packages/core/layouts', to: '/docs/guides/layout' },
  {
    from: '/docs/packages/core/layouts-of-your-own',
    to: '/docs/guides/custom-layout',
  },
  { from: '/docs/packages/core/layout-dagre', to: '/docs/guides/layout-dagre' },
  {
    from: '/docs/packages/core/layout-d3-hierarchy',
    to: '/docs/guides/layout-d3-hierarchy',
  },
  { from: '/docs/packages/core/layout-elk', to: '/docs/guides/layout-elk' },
  {
    from: '/docs/packages/core/layout-d3-force',
    to: '/docs/guides/layout-d3-force',
  },
  { from: '/docs/packages/core/lines', to: '/docs/guides/edges' },
  { from: '/docs/packages/core/turning-nodes', to: '/docs/guides/rotate' },
  {
    from: '/docs/packages/core/side-by-side',
    to: '/docs/guides/several-diagrams',
  },
  { from: '/docs/use-cases/trees', to: '/docs/guides/trees' },
  {
    from: '/docs/packages/react-edit/trees',
    to: '/docs/guides/trees#in-a-mind-map',
  },
  { from: '/docs/use-cases/own-editor', to: '/docs/guides/own-editor' },
  {
    from: '/docs/packages/react-edit/editor-root',
    to: '/docs/guides/own-editor',
  },
  {
    from: '/docs/packages/react-edit/hooks-by-job',
    to: '/docs/guides/own-editor#the-hooks-by-job',
  },
  {
    from: '/docs/packages/react-edit/save-and-load',
    to: '/docs/guides/save-and-load',
  },
  { from: '/docs/use-cases/read-only', to: '/docs/guides/permissions' },
  { from: '/docs/packages/react-edit/policy', to: '/docs/guides/permissions' },
  {
    from: '/docs/packages/react-edit/keys-and-bindings',
    to: '/docs/guides/shortcuts',
  },
  {
    from: '/docs/packages/dom/keys-and-words',
    to: '/docs/guides/shortcuts',
  },
  { from: '/docs/packages/editor/drawio-keys', to: '/docs/guides/shortcuts' },
  { from: '/docs/packages/react-edit/labels', to: '/docs/guides/translate' },
  {
    from: '/docs/packages/react-edit/context-menu',
    to: '/docs/guides/context-menu',
  },
  {
    from: '/docs/packages/react-edit/floating-parts',
    to: '/docs/guides/floating',
  },
  {
    from: '/docs/packages/editor/floating',
    to: '/docs/guides/floating#the-ready-made-editors-own-parts',
  },
  {
    from: '/docs/packages/react-edit/behaviours',
    to: '/docs/guides/extensions',
  },
  { from: '/docs/packages/core/store', to: '/docs/guides/change-in-code' },
  { from: '/docs/packages/core/rules', to: '/docs/guides/check' },
  { from: '/docs/packages/core/validate', to: '/docs/guides/check' },
  { from: '/docs/packages/dom', to: '/docs/guides/no-react' },
  { from: '/docs/packages/dom/session', to: '/docs/guides/no-react' },
  {
    from: '/docs/use-cases/ready-made-editor',
    to: '/docs/guides/ready-made-editor',
  },
  { from: '/docs/packages/editor', to: '/docs/guides/ready-made-editor' },
  {
    from: '/docs/packages/editor/adding',
    to: '/docs/guides/ready-made-editor#install',
  },
  { from: '/docs/packages/editor/regions', to: '/docs/guides/editor-panels' },
  {
    from: '/docs/packages/editor/double-click',
    to: '/docs/guides/editor-panels',
  },
  {
    from: '/docs/packages/editor/templates',
    to: '/docs/guides/editor-panels',
  },
  { from: '/docs/packages/editor/exporters', to: '/docs/guides/editor-export' },
  { from: '/docs/packages/editor/restyling', to: '/docs/guides/editor-style' },
  { from: '/docs/use-cases/files', to: '/docs/guides/files' },
  {
    from: '/docs/packages/core/mermaid',
    to: '/docs/reference/format-mermaid',
    anchors: FORMAT_ANCHORS,
  },
  {
    from: '/docs/packages/core/drawio',
    to: '/docs/reference/format-drawio-read',
    anchors: FORMAT_ANCHORS,
  },
  {
    from: '/docs/packages/core/drawio-write',
    to: '/docs/reference/format-drawio-write',
    anchors: DRAWIO_WRITE_ANCHORS,
  },
  {
    from: '/docs/packages/core/plantuml',
    to: '/docs/reference/format-plantuml',
    anchors: FORMAT_ANCHORS,
  },
  {
    from: '/docs/use-cases/export-pictures',
    to: '/docs/guides/export-browser',
    anchors: EXPORT_PICTURES_ANCHORS,
  },
  {
    from: '/docs/packages/export',
    to: '/docs/reference/export',
    anchors: EXPORT_HUB_ANCHORS,
  },
  { from: '/docs/packages/export/browser', to: '/docs/guides/export-browser' },
  {
    from: '/docs/packages/export/options',
    to: '/docs/guides/export-browser#options',
  },
  {
    from: '/docs/packages/export/selection',
    to: '/docs/guides/export-browser#steps',
  },
  {
    from: '/docs/packages/core/looks-in-pictures',
    to: '/docs/guides/export-fidelity',
    anchors: FIDELITY_ANCHORS,
  },
  { from: '/docs/packages/export/server', to: '/docs/guides/export-server' },
  { from: '/docs/packages/export/edge', to: '/docs/guides/export-server' },
  { from: '/docs/packages/export/pdf', to: '/docs/guides/export-pdf' },
  { from: '/docs/packages/cli', to: '/docs/guides/cli' },
  {
    from: '/docs/packages/cli/render',
    to: '/docs/guides/cli#draw-files-as-svg',
  },
  {
    from: '/docs/packages/cli/convert',
    to: '/docs/guides/cli#convert-between-formats',
  },
  {
    from: '/docs/packages/cli/layout',
    to: '/docs/guides/cli#write-places-back',
  },
  { from: '/docs/packages/cli/fonts', to: '/docs/guides/cli#add-a-font' },
  { from: '/docs/use-cases/ci', to: '/docs/guides/ci' },
  { from: '/docs/packages/cli/check', to: '/docs/guides/ci#steps' },
  { from: '/docs/use-cases/workflows', to: '/docs/guides/workflow-builder' },
  { from: '/docs/packages/workflow', to: '/docs/guides/workflow-builder' },
  {
    from: '/docs/use-cases/workflows/steps',
    to: '/docs/guides/workflow-steps',
  },
  {
    from: '/docs/use-cases/workflows/adding-steps',
    to: '/docs/guides/workflow-steps',
  },
  {
    from: '/docs/use-cases/workflows/settings',
    to: '/docs/guides/workflow-steps',
  },
  {
    from: '/docs/packages/workflow/step-kinds',
    to: '/docs/guides/workflow-steps',
  },
  {
    from: '/docs/packages/workflow/delete',
    to: '/docs/guides/workflow-steps',
  },
  {
    from: '/docs/use-cases/workflows/rules',
    to: '/docs/guides/workflow-connections',
  },
  {
    from: '/docs/packages/workflow/connections',
    to: '/docs/guides/workflow-connections',
  },
  {
    from: '/docs/packages/workflow/rules',
    to: '/docs/guides/workflow-connections',
  },
  { from: '/docs/use-cases/workflows/run', to: '/docs/guides/workflow-run' },
  {
    from: '/docs/use-cases/workflows/graph',
    to: '/docs/guides/workflow-run#hand-it-to-your-own-engine',
  },
  { from: '/docs/packages/workflow/run', to: '/docs/guides/workflow-run' },
  {
    from: '/docs/packages/core/graph',
    to: '/docs/guides/workflow-run#hand-it-to-your-own-engine',
  },
  {
    from: '/docs/use-cases/workflows/live-run',
    to: '/docs/guides/workflow-live',
  },
  { from: '/docs/packages/workflow/marks', to: '/docs/guides/workflow-live' },
  {
    from: '/docs/use-cases/workflows/save-and-hand-off',
    to: '/docs/guides/workflow-save',
  },
  // The workflow pages folded into the six that hold them now.
  {
    from: '/docs/guides/workflow-package',
    to: '/docs/guides/workflow-builder',
  },
  {
    from: '/docs/guides/workflow-adding-steps',
    to: '/docs/guides/workflow-steps',
  },
  { from: '/docs/guides/workflow-settings', to: '/docs/guides/workflow-steps' },
  {
    from: '/docs/guides/workflow-step-kinds',
    to: '/docs/guides/workflow-steps',
  },
  { from: '/docs/guides/workflow-delete', to: '/docs/guides/workflow-steps' },
  {
    from: '/docs/guides/workflow-connection-checks',
    to: '/docs/guides/workflow-connections',
  },
  {
    from: '/docs/guides/workflow-rules',
    to: '/docs/guides/workflow-connections',
  },
  {
    from: '/docs/guides/workflow-graph',
    to: '/docs/guides/workflow-run#hand-it-to-your-own-engine',
  },
  { from: '/docs/guides/workflow-run-flow', to: '/docs/guides/workflow-run' },
  {
    from: '/docs/guides/graph',
    to: '/docs/guides/workflow-run#hand-it-to-your-own-engine',
  },
  { from: '/docs/guides/workflow-marks', to: '/docs/guides/workflow-live' },
  {
    from: '/docs/packages',
    to: '/docs/reference',
    anchors: OLD_PACKAGES_PAGE,
  },
  { from: '/docs/packages/core/format', to: '/docs/reference/document-format' },
  { from: '/docs/packages/core/commands', to: '/docs/reference/command-list' },
  { from: '/docs/packages/core/shapes', to: '/docs/reference/shape-list' },
  {
    from: '/docs/packages/core/theme-variables',
    to: '/docs/reference/theme-variables',
  },
  { from: '/docs/packages/core/warnings', to: '/docs/reference/warnings' },
  { from: '/docs/packages/react-edit/keys', to: '/docs/reference/keys' },
  {
    from: '/docs/packages/cli/reference',
    to: '/docs/reference/cli/commands',
  },
  { from: '/docs/packages/core/examples', to: '/docs/reference/core#guides' },
  {
    from: '/docs/packages/react/examples',
    to: '/docs/reference/react#guides',
  },
  {
    from: '/docs/packages/react-edit/examples',
    to: '/docs/reference/react-edit#guides',
  },
  {
    from: '/docs/packages/editor/examples',
    to: '/docs/reference/editor#guides',
  },
  { from: '/docs/packages/dom/examples', to: '/docs/reference/dom#guides' },
  {
    from: '/docs/packages/workflow/examples',
    to: '/docs/reference/workflow#guides',
  },
  {
    from: '/docs/packages/export/examples',
    to: '/docs/reference/export#guides',
  },
  {
    from: '/docs/packages/markdown/examples',
    to: '/docs/reference/markdown#guides',
  },
  { from: '/docs/packages/cli/examples', to: '/docs/reference/cli#guides' },
  {
    from: '/docs/packages/icons/examples',
    to: '/docs/reference/icons#guides',
  },
  // Pages that only forwarded, now lines of this table.
  { from: '/docs/guides/run-what-you-drew', to: '/docs/guides/workflow-run' },
  {
    from: '/docs/guides/editing-trees',
    to: '/docs/guides/trees#in-a-mind-map',
  },
  {
    from: '/docs/packages/dom/reference',
    to: '/docs/reference/dom/session',
    reference: { entries: ['@drawsmith/dom', '@drawsmith/dom/edit'] },
  },
  {
    from: '/docs/packages/editor/reference',
    to: '/docs/reference/editor/editor',
    reference: {
      entries: [],
      props: { editor: 'EditorProps' },
      more: { slots: '/docs/reference/editor/slots#slots' },
    },
  },
  {
    from: '/docs/packages/export/reference',
    to: '/docs/reference/export',
    reference: {
      entries: [],
      props: {
        browser: 'BrowserPngOptions',
        node: 'NodePngOptions',
        wasm: 'WasmPngOptions',
        pdf: 'PdfOptions',
        flatten: 'FlattenSvgOptions',
      },
    },
  },
  {
    from: '/docs/packages/icons/reference',
    to: '/docs/reference/icons/sets',
    reference: {
      entries: ['@drawsmith/icons'],
      props: { 'icon-set': 'IconSet' },
    },
  },
  {
    from: '/docs/packages/markdown/options',
    to: '/docs/reference/markdown/plugins',
    reference: {
      entries: ['@drawsmith/markdown'],
      props: { markdown: 'DrawsmithMarkdownOptions' },
    },
  },
  {
    from: '/docs/packages/react-edit/hooks',
    to: '/docs/reference/react-edit/hooks',
    reference: { entries: ['@drawsmith/react/edit', '@drawsmith/dom/edit'] },
  },
  {
    from: '/docs/packages/react-edit/labels-reference',
    to: '/docs/reference/dom/labels#Labels',
    reference: {
      entries: ['@drawsmith/dom/edit'],
      props: { labels: 'Labels' },
    },
  },
  {
    from: '/docs/packages/react/components',
    to: '/docs/reference/react/diagram',
    reference: {
      entries: ['@drawsmith/react', '@drawsmith/react/server'],
      more: { 'props-diagram': 'Diagram', 'props-handle': 'DiagramHandle' },
    },
  },
  {
    from: '/docs/packages/react/hooks',
    to: '/docs/reference/react/drawing',
    reference: { entries: ['@drawsmith/react', '@drawsmith/react/server'] },
  },
  {
    from: '/docs/packages/react/types',
    to: '/docs/reference/react/content',
    reference: { entries: ['@drawsmith/react', '@drawsmith/core'] },
  },
  {
    from: '/docs/packages/workflow/reference',
    to: '/docs/reference/workflow/steps',
    reference: {
      entries: [
        '@drawsmith/workflow',
        '@drawsmith/workflow/run',
        '@drawsmith/workflow/edit',
      ],
    },
  },
  { from: '/docs/reference/compatibility', to: '/docs/learn/stability' },
  { from: '/docs/start/editing', to: '/docs/guides/ready-made-editor' },
  { from: '/docs/start/react', to: '/docs/guides/diagram' },
  // The Show diagrams guides folded into one page per task.
  { from: '/docs/guides/react-app', to: '/docs/guides/diagram' },
  { from: '/docs/guides/react', to: '/docs/guides/diagram' },
  { from: '/docs/guides/react-server', to: '/docs/guides/server' },
  { from: '/docs/guides/svg-string', to: '/docs/guides/server' },
  { from: '/docs/guides/streaming', to: '/docs/guides/model-output' },
  { from: '/docs/guides/markdown-package', to: '/docs/guides/markdown' },
  {
    from: '/docs/guides/markdown-plugins',
    to: '/docs/guides/markdown',
    anchors: { caching: '#options' },
  },
  { from: '/docs/guides/markdown-frameworks', to: '/docs/guides/markdown' },
  {
    from: '/docs/guides/touch',
    to: '/docs/guides/accessibility#on-a-touch-screen',
  },
  { from: '/docs/guides/custom-viewer', to: '/docs/reference/custom-viewer' },
  // Guides folded into others when the editor guides were written again.
  { from: '/docs/guides/editor-root', to: '/docs/guides/own-editor' },
  {
    from: '/docs/guides/hooks-by-job',
    to: '/docs/guides/own-editor#the-hooks-by-job',
  },
  { from: '/docs/guides/policy', to: '/docs/guides/permissions' },
  { from: '/docs/guides/keys-and-words', to: '/docs/guides/shortcuts' },
  { from: '/docs/guides/drawio-keys', to: '/docs/guides/shortcuts' },
  {
    from: '/docs/guides/editor-floating',
    to: '/docs/guides/floating#the-ready-made-editors-own-parts',
  },
  { from: '/docs/guides/validate', to: '/docs/guides/check' },
  { from: '/docs/guides/no-react-session', to: '/docs/guides/no-react' },
  {
    from: '/docs/guides/editor-in-your-app',
    to: '/docs/guides/ready-made-editor',
  },
  { from: '/docs/guides/editor', to: '/docs/guides/ready-made-editor' },
  {
    from: '/docs/guides/editor-install',
    to: '/docs/guides/ready-made-editor#install',
  },
  {
    from: '/docs/guides/editor-double-click',
    to: '/docs/guides/editor-panels',
  },
  {
    from: '/docs/guides/editor-templates',
    to: '/docs/reference/editor-templates',
  },
  // The two lists that became columns of the roadmap.
  {
    from: '/docs/coming-soon',
    to: '/docs/roadmap#planned',
    roadmap: ['next', 'planned', 'considered'],
  },
  {
    from: '/docs/known-limits',
    to: '/docs/roadmap#known-limits',
    roadmap: ['limit'],
  },
  // The Learn pages folded into the path and the concept pages.
  {
    from: '/docs/learn/install',
    to: '/docs/learn/show-a-diagram',
    anchors: {
      vite: '/docs/learn/show-a-diagram',
      'draw-on-a-server-or-in-a-build-step': '/docs/guides/server',
      'the-packages': '/docs/learn/how-it-works#the-packages',
    },
  },
  { from: '/docs/learn/first-diagram', to: '/docs/guides/server' },
  { from: '/docs/learn/choosing', to: '/docs#find-your-task' },
  {
    from: '/docs/learn/core',
    to: '/docs/learn/how-it-works',
    anchors: { 'entry-points': '/docs/reference' },
  },
  {
    from: '/docs/guides/icons-built-in',
    to: '/docs/guides/icons#only-the-icons-you-use',
  },
  {
    from: '/docs/guides/icons-in-nodes',
    to: '/docs/guides/icons',
    anchors: ICONS_IN_NODES,
  },
  { from: '/docs/guides/icons-own-svg', to: '/docs/guides/icons' },
  {
    from: '/docs/guides/editor-icons',
    to: '/docs/guides/icons',
    anchors: EDITOR_ICONS,
  },
  {
    from: '/docs/guides/icon-sets',
    to: '/docs/guides/icons#icons-from-iconify',
  },
  {
    from: '/docs/guides/icons-cloud',
    to: '/docs/guides/icons#the-cloud-providers-icons',
  },
  { from: '/docs/guides/own-shapes', to: '/docs/guides/custom-shapes' },
  { from: '/docs/guides/editor-languages', to: '/docs/guides/rtl' },
  // The Style group's pages folded into one home each.
  {
    from: '/docs/guides/react-theming',
    to: '/docs/guides/theme',
    anchors: {
      'choose-where-light-and-dark-come-from':
        '#where-light-and-dark-come-from',
      'text-on-a-palette-colour': '#your-colours-inside-a-theme',
      'the-first-paint-on-a-server': '#the-same-look-everywhere',
      'content-of-your-own-in-the-same-colours': '#the-same-look-everywhere',
      'a-theme-of-your-own': '#steps',
      'change-colours-with-css': '#steps',
    },
  },
  {
    from: '/docs/guides/themes',
    to: '/docs/guides/theme',
    anchors: {
      'colours-are-variables': '#steps',
      'a-theme-of-your-own': '#steps',
      'live-states-marks': '#live-states',
      fonts: '/docs/guides/fonts',
    },
  },
  { from: '/docs/guides/export-fonts', to: '/docs/guides/fonts' },
  // The reference's own pages folded into its home and its hubs.
  {
    from: '/docs/reference/packages',
    to: '/docs/reference',
    anchors: OLD_PACKAGES_PAGE,
  },
  { from: '/docs/reference/core-examples', to: '/docs/reference/core#guides' },
  {
    from: '/docs/reference/react-examples',
    to: '/docs/reference/react#guides',
  },
  {
    from: '/docs/reference/react-edit-examples',
    to: '/docs/reference/react-edit#guides',
  },
  {
    from: '/docs/reference/editor-examples',
    to: '/docs/reference/editor#guides',
  },
  { from: '/docs/reference/dom-examples', to: '/docs/reference/dom#guides' },
  {
    from: '/docs/reference/workflow-examples',
    to: '/docs/reference/workflow#guides',
  },
  {
    from: '/docs/reference/export-examples',
    to: '/docs/reference/export#guides',
  },
  {
    from: '/docs/reference/markdown-examples',
    to: '/docs/reference/markdown#guides',
  },
  { from: '/docs/reference/cli-examples', to: '/docs/reference/cli#guides' },
  {
    from: '/docs/reference/icons-examples',
    to: '/docs/reference/icons#guides',
  },
  // The files and pictures guides folded into one page per task.
  {
    from: '/docs/guides/mermaid',
    to: '/docs/reference/format-mermaid',
    anchors: FORMAT_ANCHORS,
  },
  {
    from: '/docs/guides/drawio',
    to: '/docs/reference/format-drawio-read',
    anchors: FORMAT_ANCHORS,
  },
  {
    from: '/docs/guides/drawio-write',
    to: '/docs/reference/format-drawio-write',
    anchors: DRAWIO_WRITE_ANCHORS,
  },
  {
    from: '/docs/guides/plantuml',
    to: '/docs/reference/format-plantuml',
    anchors: FORMAT_ANCHORS,
  },
  {
    from: '/docs/guides/export-pictures',
    to: '/docs/guides/export-browser',
    anchors: EXPORT_PICTURES_ANCHORS,
  },
  {
    from: '/docs/guides/export',
    to: '/docs/reference/export',
    anchors: EXPORT_HUB_ANCHORS,
  },
  {
    from: '/docs/guides/export-options',
    to: '/docs/guides/export-browser#options',
  },
  {
    from: '/docs/guides/export-selection',
    to: '/docs/guides/export-browser#steps',
  },
  { from: '/docs/guides/export-edge', to: '/docs/guides/export-server' },
  { from: '/docs/guides/cli-render', to: '/docs/guides/cli#draw-files-as-svg' },
  {
    from: '/docs/guides/cli-convert',
    to: '/docs/guides/cli#convert-between-formats',
  },
  { from: '/docs/guides/cli-layout', to: '/docs/guides/cli#write-places-back' },
  { from: '/docs/guides/cli-fonts', to: '/docs/guides/cli#add-a-font' },
  { from: '/docs/guides/cli-check', to: '/docs/guides/ci#steps' },
  { from: '/docs/reference/cli-usage', to: '/docs/reference/cli/commands' },
  // Step 1 for Vite, folded into step 1 once every page showed a Vite app.
  { from: '/docs/learn/vite', to: '/docs/learn/show-a-diagram' },
];

/** The line of an old address, if it is one. */
export function movedFrom(address: string): MovedAddress | undefined {
  return MOVED.find(m => m.from === address);
}

/** The address a page had before it moved, if it moved whole: what the
 *  reference reads to keep linking a bare name as the page's package's own
 *  pages did. */
export function formerAddress(address: string): string | undefined {
  return MOVED.find(m => m.to === address)?.from;
}
