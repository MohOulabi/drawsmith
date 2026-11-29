import { referenceData } from './data';
import { isRebuilt } from './standard';

/*
 * The index of every name of the API that has a reference entry, made
 * from the reference pages themselves: each reference component a page
 * holds says which names it gives an entry and at which anchor. A code
 * name in prose is linked through it (`remarkCodeLinks`), and the site's
 * check holds rebuilt pages to it.
 */

export type { NameEntry } from './data';

import type { NameEntry } from './data';

/**
 * Names the sections not yet rebuilt describe in a guide rather than in a
 * reference entry, with the heading that describes them. Each goes when
 * its section gains a reference entry for it, which then wins.
 */
export const GUIDE_ENTRIES: Readonly<Record<string, string>> = {
  Canvas: '/docs/packages/react-edit/editor-root#canvas',
  EditorRoot: '/docs/packages/react-edit/editor-root#editorroot',
  createTheme: '/docs/packages/core/themes',
  Theme: '/docs/packages/core/themes',
  renderDiagram: '/docs/packages/core/svg-string',
  coerceDoc: '/docs/packages/core/document',
  fromMermaid: '/docs/packages/core/mermaid',
  loadMermaid: '/docs/packages/core/mermaid',
  fromPlantUML: '/docs/packages/core/plantuml',
  loadPlantUML: '/docs/packages/core/plantuml',
  layoutDoc: '/docs/packages/core/layouts',
  ShapeDefinition: '/docs/packages/core/shapes-of-your-own',
  SceneTransform: '/docs/packages/core/shapes-of-your-own',
  IconSet: '/docs/packages/icons/reference#props-icon-set',
  FontSet: '/docs/packages/core/fonts',
  createFontSet: '/docs/packages/core/fonts',
  LayoutEngine: '/docs/packages/core/layouts-of-your-own',
  NodeSizer:
    '/docs/packages/react/content#sizes-and-why-layout-needs-them-first',
  DrawingOptions: '/docs/packages/react/hooks#api-diagramsceneoptions',
  ShowingOptions: '/docs/packages/react/components#api-diagramprops',
  renderSvg: '/docs/packages/core/svg-string',
  fontFaceCss: '/docs/packages/core/fonts',
  combineIcons: '/docs/packages/icons/iconify',
  createDiagramIndex: '/docs/packages/core',
  MermaidEmpty: '/docs/packages/core/mermaid',
  LayoutDocOptions: '/docs/packages/core/layouts',
  'LayoutDocOptions.stackLeaves': '/docs/packages/core/layouts',
  // The words of a style, the same in a node's, a line's, a frame's and a
  // mark's.
  textColor: '/docs/packages/core/format#node-style',
  strokeWidth: '/docs/packages/core/format#node-style',
};

/** The names an `<ApiEntries>` tag lists in its `names`. */
export function namesIn(tag: string): string[] {
  const list = /names=\{\[([^\]]*)\]\}/.exec(tag)?.[1] ?? '';
  return [...list.matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1] ?? '');
}

let index: Map<string, NameEntry> | undefined;
let fields: readonly { section: string; name: string; entry: NameEntry }[] = [];

/** The package section a page is in: `packages/react` for its pages. */
export function sectionOf(page: string): string {
  return /^\/docs\/(packages\/[^/]+|[^/]+)/.exec(page)?.[1] ?? '';
}

/** The index of names, read from the data made before the build. */
export function nameIndex(): Map<string, NameEntry> {
  if (index) return index;
  const data = referenceData();
  index = new Map(Object.entries(data.names));
  fields = data.fields;
  return index;
}

/** The name a code span stands for: `<Diagram marks>` is `Diagram`,
 *  `relayout()` is `relayout`, `renderNode(node, state)` is `renderNode`. */
export function nameIn(code: string): string | undefined {
  const text = code.trim();
  const jsx = /^<\/?([A-Z][\w.]*)[\s/>]/.exec(`${text} `);
  if (jsx) return jsx[1];
  const call = /^([A-Za-z_$][\w$.]*)\(.*\)$/.exec(text);
  if (call) return call[1];
  if (/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(text)) return text;
  return undefined;
}

/** Whether a name reads as a name of an API rather than a value or a word:
 *  it has a capital letter after its start, or starts with one, or is a
 *  call or a JSX element. Such a name on a rebuilt page must have an
 *  entry. */
export function looksLikeApi(code: string): boolean {
  const text = code.trim();
  if (/^<[A-Z]/.test(text)) return true;
  const name = nameIn(text);
  if (!name) return false;
  if (/^[A-Z][a-z]+$/.test(name)) return false;
  // A constant in capitals (an example's own `RECORDED`, a Mermaid word
  // such as `TB`) is a value unless the index knows it.
  if (/^[A-Z0-9_]+$/.test(name)) return nameIndex().has(name);
  return /[A-Z]/.test(name) || /\(.*\)$/.test(text);
}

/** Names of React, the DOM, the language and the tools a page shows
 *  beside the library, which have entries in their own docs and not here. */
export const FOREIGN_NAMES: ReadonlySet<string> = new Set([
  'useState',
  'useEffect',
  'useMemo',
  'useRef',
  'useCallback',
  'useTransition',
  'useCompletion',
  'streamText',
  'toUIMessageStream',
  'createUIMessageStreamResponse',
  'isLoading',
  'onClick',
  'onPointerDown',
  'onKeyDown',
  'className',
  'ReactNode',
  'ReactElement',
  'CSSProperties',
  'Promise',
  'AbortSignal',
  'Response',
  'Request',
  'TextDecoder',
  'ReadableStream',
  'MouseEvent',
  'KeyboardEvent',
  'HTMLElement',
  'JSON.parse',
  'JSON.stringify',
  'Math.min',
  'Math.max',
  'setTimeout',
  'requestAnimationFrame',
  'prefers-reduced-motion',
  'GET',
  'POST',
  'README',
  'ELK',
  'foreignObject',
  'var',
  'closest',
  'getServerSideProps',
  'viewBox',
  'sequenceDiagram',
  'stateDiagram',
  'flowchart',
  'cacheComponents',
  'import',
]);

/**
 * Where a code name on `page` links to, or undefined: its entry, or for a
 * bare field name (`settleAfter`, `nodeSize`) the first field of that
 * name in the page's own section, so `streaming` on a React page is the
 * prop and not another package's field.
 */
export function linkFor(code: string, page?: string): string | undefined {
  const found = linkForName(code, page);
  if (found) return found;
  // A field reached through a parameter, such as `state.mark`, links to the
  // field when the name before it is not a type.
  const name = nameIn(code);
  if (page && isRebuilt(page) && name?.includes('.') && /^[a-z]/.test(name))
    return linkForName(name.slice(name.lastIndexOf('.') + 1), page);
  return undefined;
}

function linkForName(code: string, page?: string): string | undefined {
  const name = nameIn(code);
  if (!name || FOREIGN_NAMES.has(name)) return undefined;
  // Outside a rebuilt section only what reads as a name of the API is
  // linked: a plain word there may be a value, not the field it shares a
  // name with.
  if (page && !isRebuilt(page) && !looksLikeApi(code)) return undefined;
  const all = nameIndex();
  const section = page ? sectionOf(page) : '';
  if (section) {
    const own = fields.find(f => f.section === section && f.name === name);
    const top = all.get(name);
    if (top && sectionOf(top.page) === section) return top.href;
    if (own) return own.entry.href;
  }
  const top = all.get(name)?.href;
  if (top) return top;
  // A field named alone (`fromLabel`) links to the one type that has a
  // field of that name, when exactly one does: only on a rebuilt page,
  // where a plain word is held to mean the API's.
  if (page && isRebuilt(page) && !name.includes('.')) {
    const owners = new Set<string>();
    for (const [key, entry] of all)
      if (key.endsWith(`.${name}`) && key.split('.').length === 2)
        owners.add(entry.href);
    if (owners.size === 1) return [...owners][0];
    // Where several types have it, the document's own is the one meant.
    const ofDoc = all.get(`DiagramDoc.${name}`)?.href;
    if (ofDoc) return ofDoc;
    // Otherwise a field of the format (an edge's `fromPort`, say) is meant
    // before a field of the same name another package's type has.
    const ofFormat = [...owners].filter(href =>
      href.startsWith('/docs/packages/core/format#')
    );
    if (ofFormat.length === 1) return ofFormat[0];
  }
  return undefined;
}
