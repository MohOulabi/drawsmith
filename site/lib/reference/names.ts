import { formerAddress } from '../moved';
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
 * Names a guide describes rather than a reference entry, with the heading
 * that describes them. A name of the API has its entry in the reference,
 * which wins: these are the words of a style, the same in a node's, a
 * line's, a frame's and a mark's, which the format page lists.
 */
export const GUIDE_ENTRIES: Readonly<Record<string, string>> = {
  textColor: '/docs/reference/document-format#node-style',
  strokeWidth: '/docs/reference/document-format#node-style',
};

/** The names an `<ApiEntries>` tag lists in its `names`. */
export function namesIn(tag: string): string[] {
  const list = /names=\{\[([^\]]*)\]\}/.exec(tag)?.[1] ?? '';
  return [...list.matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1] ?? '');
}

let index: Map<string, NameEntry> | undefined;
let fields: readonly { section: string; name: string; entry: NameEntry }[] = [];

/** The package section a page is in, `packages/react`: the reference
 *  pages of a package, and the guides that were that package's own pages
 *  before the docs were laid out by task, which still link a bare field
 *  name as that package's until they are written again. */
export function sectionOf(page: string): string {
  const at = formerAddress(page) ?? page;
  const reference = /^\/docs\/reference\/([^/]+)/.exec(at)?.[1];
  if (reference) return `packages/${reference}`;
  return /^\/docs\/(packages\/[^/]+|[^/]+)/.exec(at)?.[1] ?? '';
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
  // Vite's own setting, named where a Vite app needs it.
  'optimizeDeps.exclude',
  'optimizeDeps.include',
  'useState',
  'useEffect',
  'useMemo',
  'useRef',
  'useCallback',
  'useTransition',
  'useCompletion',
  'streamText',
  'textStream',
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
  // Next.js, Vite, React and the language, named in the glossary and the
  // guides.
  'connection',
  'optimizeDeps',
  'serverExternalPackages',
  'allowedDevOrigins',
  'outputFileTracingIncludes',
  'renderToStaticMarkup',
  'Intl.PluralRules',
  // elkjs's own option.
  'workerFactory',
  // unified, Fumadocs, Astro and Docusaurus, which take the Markdown
  // plugin.
  'processSync',
  'mdxOptions.remarkPlugins',
  'markdown.remarkPlugins',
  'beforeDefaultRemarkPlugins',
  'customCss',
  // Words of Mermaid's own text: directives, front matter, requirement
  // kinds and the C4 macros.
  'classDef',
  'accTitle',
  'accDescr',
  'ticketBaseUrl',
  'disableMulticolor',
  'interfaceRequirement',
  'physicalRequirement',
  'designConstraint',
  'C4Context',
  'C4Component',
  'C4Dynamic',
  'C4Deployment',
  'AddElementTag',
  'RoundedBoxShape',
  'UpdateLayoutConfig',
  'UpdateRelStyle',
  'UpdateElementStyle',
  'Node_L',
  'Node_R',
  'Person_Ext',
  'SystemDb',
  'SystemDb_Ext',
  'ContainerQueue',
  '_Ext',
  'Enterprise_Boundary',
  'Container_Boundary',
  'Deployment_Node',
  'BiRel',
  'Rel_Back',
  'Rel_U',
  'Rel_L',
  'Rel_R',
  'RelIndex',
  // A participant's name misspelt in a sample of Mermaid text.
  'APi',
  // Names in the workflow step card a reader copies into the app, which
  // the reference has no entry for yet.
  'onSwitch',
  'isStepOff',
]);

/** The document's own types, in the order a field named alone is looked
 *  for in them. */
const DOCUMENT_TYPES: readonly string[] = [
  'DiagramDoc',
  'DiagramNode',
  'DiagramEdge',
  'DiagramGroup',
  'NodeStyle',
  'EdgeStyle',
  'GroupStyle',
];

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
    // Where several types have it, the document's own is the one meant:
    // the document's, then a node's, a line's or a group's, then their
    // styles'.
    for (const type of DOCUMENT_TYPES) {
      const own = all.get(`${type}.${name}`)?.href;
      if (own) return own;
    }
    // Otherwise a field of the format (an edge's `fromPort`, say) is meant
    // before a field of the same name another package's type has.
    const ofFormat = [...owners].filter(href =>
      href.startsWith('/docs/reference/document-format#')
    );
    if (ofFormat.length === 1) return ofFormat[0];
    // Otherwise the first package's own, in the reference's order, and a
    // component's prop before the same field of its props type: a prop
    // such as `defaultDoc` that EditorRoot and the editors built on it
    // all take is meant as EditorRoot's.
    for (const [key, entry] of all) {
      const [type, field, more] = key.split('.');
      if (field !== name || more !== undefined || !type) continue;
      if (type.endsWith('Props') && all.has(`${type.slice(0, -5)}.${name}`))
        continue;
      if (entry.page.startsWith('/docs/reference/')) return entry.href;
    }
  }
  return undefined;
}
