import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** One entry point of a package, as `exports` names it. */
export interface PackageEntry {
  /** The import name, `@drawsmith/core/svg`. */
  name: string;
  /** What it holds, in a line; absent for entries a host does not use. */
  holds?: string;
  /** Its gzipped size budget in kB, when the repository holds it to one. */
  budgetKb?: number;
  /** Loaded by other entries on demand, not imported by a host. */
  internal: boolean;
}

/** One published package and its entries. */
export interface PackageInfo {
  name: string;
  description: string;
  entries: PackageEntry[];
}

/* What each entry holds, in the docs' words. An entry that is not here is
   listed with its name and budget only. */
const HOLDS: Record<string, string> = {
  '@drawsmith/core':
    'The document types, coerceDoc, the shapes, describeDoc and the text measurer interface',
  '@drawsmith/core/edit':
    'Everything that changes a document: ops, commands, the store and its history',
  '@drawsmith/core/validate':
    'validateDoc, strict validation against schema v1',
  '@drawsmith/core/diagram-index':
    'What is under a point, inside a rectangle or in view',
  '@drawsmith/core/graph': 'readGraph: a document read as a graph, to run it',
  '@drawsmith/core/make-room':
    'makeRoomPlan: what moves down when an edit makes a node taller',
  '@drawsmith/core/layout':
    'layoutDoc, which loads ELK and the other layouts on demand',
  '@drawsmith/core/layout/elk-worker': 'The worker ELK runs in, in a browser',
  '@drawsmith/core/json':
    'fromJson: a document written as JSON text, read whole or as it arrives',
  '@drawsmith/core/file':
    'coerceFile and the page helpers: a file of several pages, each a whole document',
  '@drawsmith/core/mermaid': 'fromMermaid, every Mermaid type read at once',
  '@drawsmith/core/mermaid/load':
    'loadMermaid: the same as a promise, loading one reader per type',
  '@drawsmith/core/mermaid/write': 'toMermaid: a document back to Mermaid',
  '@drawsmith/core/drawio':
    'fromDrawio: a draw.io file read into a document, every node placed',
  '@drawsmith/core/drawio/write':
    'toDrawio: a document to a draw.io file, laid out as a picture is',
  '@drawsmith/core/plantuml': 'fromPlantUML, every PlantUML type read at once',
  '@drawsmith/core/plantuml/load':
    'loadPlantUML: the same as a promise, loading one reader per type',
  '@drawsmith/core/routing': 'routeDoc, the edge router over placed boxes',
  '@drawsmith/core/routing/edit': 'The router an editing session keeps',
  '@drawsmith/core/render':
    'renderDiagram: Mermaid or a document to an SVG string in one call',
  '@drawsmith/core/svg': 'measure, buildScene and renderSvg',
  '@drawsmith/core/svg/selection': 'selectionScene: part of a diagram',
  '@drawsmith/core/theme':
    'createTheme, the default theme, and the theme written as CSS',
  '@drawsmith/core/document':
    'Questions about a document: its rows, stacks, regions and how it is edited',
  '@drawsmith/core/text':
    'Text measured from metric tables, the same everywhere',
  '@drawsmith/core/text/build': 'Builds a metric table from a font file',
  '@drawsmith/core/font-set': 'Your own fonts, as one value',
  '@drawsmith/core/theme.css': 'The colours as CSS variables, light and dark',
  '@drawsmith/core/fonts.css': 'The bundled fonts, Fustat and Inter Arabic',
  '@drawsmith/core/schema.json': 'The document format as JSON Schema',
  '@drawsmith/core/ops.schema.json': 'The ops as JSON Schema',
  '@drawsmith/react':
    'Diagram, useDiagramScene, drawDiagram and the scene drawn',
  '@drawsmith/react/edit':
    'Canvas, EditorRoot, the editing hooks, and the session’s names a React host uses',
  '@drawsmith/dom':
    'The mark store and the viewport’s types, with no framework',
  '@drawsmith/dom/edit':
    'createEditor, the editing session on one svg, with its keys, clipboard, labels, element tree and snapping',
  '@drawsmith/dom/overlay':
    'defaultLooks and layOutOverlay: the editor’s overlay as drawing records, for any binding',
  '@drawsmith/dom/make-room':
    'makeRoom: shapes below a node that grew move down to keep their gap',
  '@drawsmith/dom/overlay/draw':
    'drawOverlays: the editor’s overlay drawn in a page with no framework',
  '@drawsmith/dom/stream':
    'createStream: text that arrives, written into an editing session while a person edits',
  '@drawsmith/react/server': 'ServerDiagram, prepareDiagram and StaticDiagram',
  '@drawsmith/markdown': 'remarkDrawsmith and rehypeDrawsmith',
  '@drawsmith/export': 'flattenSvg: an SVG any renderer draws',
  '@drawsmith/export/node': 'PNG on a server, through resvg',
  '@drawsmith/export/wasm': 'PNG at the edge, through resvg in WebAssembly',
  '@drawsmith/export/browser': 'PNG in a page, and the editor’s PNG export',
  '@drawsmith/export/pdf':
    'PDF with real text in pages, workers and servers, and the editor’s PDF export',
  '@drawsmith/cli': 'The drawsmith command, and run() from code',
  '@drawsmith/cli/font': 'buildFontModule, as drawsmith font add',
  '@drawsmith/icons': 'Sixty icons, one module each',
  '@drawsmith/icons/all': 'Every built-in icon, with Mermaid’s names',
  '@drawsmith/icons/svg': 'Icon sets from your own SVG files',
  '@drawsmith/icons/iconify': 'Icon sets from Iconify JSON',
  '@drawsmith/icons/cloud': 'AWS, Azure and Google Cloud icon files',
  '@drawsmith/workflow':
    'defineSteps, the connection rule, the rules and their words',
  '@drawsmith/workflow/run':
    'runWorkflow, whenAll, eventMarks and RUN_MARKS: a drawn flow run and shown',
  '@drawsmith/workflow/edit':
    'deleteAndJoin: a delete that keeps the flow joined',
  '@drawsmith/workflow/run.css': 'The motion of a line a run is passing along',
};

/** What each package is for, in a line, in the docs' words. */
export const PACKAGE_LINES: Record<string, string> = {
  '@drawsmith/core':
    'The engine: the document, Mermaid and draw.io in and out, PlantUML in, layout, routing and the SVG string. No React and no DOM, so it runs in Node, Bun, workers and browsers.',
  '@drawsmith/react':
    'The viewer, the editing surface and its hooks, and drawing on a React server.',
  '@drawsmith/dom':
    'Editing and viewing with no framework: the session a page without React starts, and what a binding for another framework is built on.',
  '@drawsmith/markdown':
    'Draws fenced Mermaid and Drawsmith blocks in Markdown as inline SVG when a site is built.',
  '@drawsmith/export':
    'PNG on a server, at the edge and in a page, through an SVG any renderer draws, and PDF with real text everywhere.',
  '@drawsmith/cli':
    'The drawsmith command: render, convert, check and lay out files, for build steps and CI.',
  '@drawsmith/icons':
    'Icons as plain data: sixty built in, sets from Iconify JSON, and the cloud providers\u2019 icon files.',
  '@drawsmith/workflow':
    'Steps for a workflow people draw: step types as data, which lines connect them, the rules a flow meets, and a small runner that calls a handler for each step.',
};

/** The packages the page lists, in order: the engine, then outward. */
const ORDER = [
  'core',
  'react',
  'dom',
  'workflow',
  'markdown',
  'export',
  'cli',
  'icons',
];

interface Budget {
  entry: string;
  limitKb: number;
}

/** Every published package and its entries, read from the packages' own
 *  `package.json` files and the size budgets the repository keeps. */
export function readPackages(): PackageInfo[] {
  const budgets = new Map(
    (
      JSON.parse(
        readFileSync(join(ROOT, 'scripts/size-budgets.json'), 'utf8')
      ) as { budgets: Budget[] }
    ).budgets.map(b => [b.entry, b.limitKb])
  );
  // Only the packages named in ORDER are listed: a folder that is not
  // released yet stays off the page.
  const folders = readdirSync(join(ROOT, 'packages'))
    .filter(folder => ORDER.includes(folder))
    .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return folders.map(folder => {
    const manifest = JSON.parse(
      readFileSync(join(ROOT, 'packages', folder, 'package.json'), 'utf8')
    ) as {
      name: string;
      description?: string;
      exports?: Record<string, unknown>;
    };
    const entries = Object.keys(manifest.exports ?? {})
      .filter(key => key !== './package.json')
      .map(key => {
        const name =
          key === '.' ? manifest.name : `${manifest.name}/${key.slice(2)}`;
        const budgetKb = budgets.get(name);
        return {
          name,
          holds: HOLDS[name],
          internal: name.includes('/internal/'),
          ...(budgetKb !== undefined ? { budgetKb } : {}),
        };
      });
    return {
      name: manifest.name,
      description: PACKAGE_LINES[manifest.name] ?? manifest.description ?? '',
      entries,
    };
  });
}
