import type { ExampleEntry } from './index';

/** What to try in each kit's editor: the same editor, so the same words. */
const KIT_TRY =
  'Press Add and type a name, then Escape. Right-click a stage for its menu and choose Rename: the label field below takes focus. Pick a colour, then Undo. Tab to the toolbar and move along it with the arrow keys.';

/** The shadcn files the example imports, each with the command that
 *  writes it into a reader's app. */
const SHADCN_FILES = [
  ['button', 'npx shadcn@latest add button'],
  ['input', 'npx shadcn@latest add input'],
  ['label', 'npx shadcn@latest add label'],
  ['dropdown-menu', 'npx shadcn@latest add dropdown-menu'],
  ['toggle-group', 'npx shadcn@latest add toggle-group'],
  ['toggle', 'npx shadcn@latest add toggle-group'],
] as const;

/** The examples of the guides on your own editor and on UI kits, by the
 *  name each page gives `<Example>`. Each part of the docs keeps its
 *  entries in a file of its own, which `index.ts` spreads in, so work on
 *  one part edits no shared file. */
export const KIT_GUIDE_EXAMPLES: Record<string, ExampleEntry> = {
  'build-an-editor': {
    title: 'An editor with controls of your own',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      'src/App.tsx',
      { path: 'src/order-editor.tsx', tag: 'changed' },
      { path: 'src/toolbar.tsx', tag: 'new' },
      { path: 'src/node-panel.tsx', tag: 'new' },
      'src/order-flow.json',
    ],
    runs: 'in the browser',
    try: 'Press Add and type a name. Click one stage and rename or colour it in the panel under the canvas. Shift and click a second stage, then press Connect.',
  },
  'kit-shadcn': {
    title: 'A small editor made of shadcn components',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/editor/toolbar.tsx', tag: 'new' },
      { path: 'src/editor/node-menu.tsx', tag: 'new' },
      { path: 'src/editor/inspector.tsx', tag: 'new' },
      { path: 'src/editor/editor-parts.ts', tag: 'new' },
      { path: 'src/order-flow.json', tag: 'new' },
      ...SHADCN_FILES.map(([file, command]) => ({
        path: `src/components/ui/${file}.tsx`,
        standIn: `what ${command} writes`,
      })),
    ],
    runs: 'in the browser',
    try: KIT_TRY,
  },
  'kit-ariakit': {
    title: 'A small editor made of Ariakit components',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/editor/toolbar.tsx', tag: 'new' },
      { path: 'src/editor/node-menu.tsx', tag: 'new' },
      { path: 'src/editor/inspector.tsx', tag: 'new' },
      { path: 'src/editor/editor-parts.ts', tag: 'new' },
      { path: 'src/editor/editor.css', tag: 'new' },
      { path: 'src/main.tsx', tag: 'add' },
      { path: 'src/order-flow.json', tag: 'new' },
    ],
    runs: 'in the browser',
    try: KIT_TRY,
  },
  'kit-uisdk': {
    title: 'A small editor made of UI SDK components',
    host: 'vite',
    live: true,
    folder: true,
    files: [
      { path: 'src/App.tsx', tag: 'changed' },
      { path: 'src/editor/toolbar.tsx', tag: 'new' },
      { path: 'src/editor/node-menu.tsx', tag: 'new' },
      { path: 'src/editor/inspector.tsx', tag: 'new' },
      { path: 'src/editor/editor-parts.ts', tag: 'new' },
      { path: 'src/editor/editor.css', tag: 'new' },
      { path: 'src/main.tsx', tag: 'add' },
      { path: 'src/order-flow.json', tag: 'new' },
    ],
    runs: 'in the browser',
    try: KIT_TRY,
  },
};
