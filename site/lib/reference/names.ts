import { formerAddress } from '../moved';
import { referenceNames } from './data';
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
  const data = referenceNames();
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

/** The names a page has in view, each with how often it is named. */
export type PageNames = ReadonlyMap<string, number>;

/** The names a page's source holds that read as names of the API: each
 *  identifier with a capital letter in it (`Diagram`, `FontFaceSource`,
 *  `mindMap`), never a plain word, with how often each is named. They are
 *  what the page has in view, for a member named alone. */
export function namesInCode(text: string): Map<string, number> {
  const found = new Map<string, number>();
  for (const word of text.match(/[A-Za-z_$][\w$]*/g) ?? [])
    if (/[A-Z]/.test(word)) found.set(word, (found.get(word) ?? 0) + 1);
  return found;
}

/*
 * A member named alone, `source` or `src`, links only to an owner the page
 * has in view: a type or component the page names (given as `near`, the
 * names `pageNames` reads from the page's source and the files of the
 * examples it shows), a props type whose component it names, a type whose
 * name starts with a function's it names (`RenderDiagramOptions` for
 * `renderDiagram`, `DiagramStore` for `createDiagramStore`), the document's own types, which every page speaks
 * of, or on a reference page the fields of its own package. A dotted name
 * whose first part is a value, `doc.nodes` or `state.mark`, links only
 * where that first part is its owner's name or the end of it (`doc` is
 * `DiagramDoc`, `state` is `ContentState`). That a member has one owner in
 * the whole API is not enough: `src` and `theme.css` are a folder and a
 * file far more often than `FontFaceSource.src` and `ThemeScope.css`.
 */

/** The owners of a member, in the reference's order: each type with an
 *  entry `<type>.<member>`. */
function ownersOf(member: string): readonly string[] {
  if (!owners) {
    owners = new Map();
    for (const key of nameIndex().keys()) {
      const [type, field, more] = key.split('.');
      if (!(type && field) || more !== undefined) continue;
      owners.set(field, [...(owners.get(field) ?? []), type]);
    }
  }
  return owners.get(member) ?? [];
}
let owners: Map<string, string[]> | undefined;

const startsOf = new WeakMap<PageNames, [string, number][]>();

/** The starts of the type names a page's functions bring into view, each
 *  with how often its function is named: a function's own name
 *  capitalised (`renderDiagram` gives `RenderDiagramOptions`), and without
 *  its `create` or `use` (`createDiagramStore` gives `DiagramStore`). */
function starts(near: PageNames): [string, number][] {
  let found = startsOf.get(near);
  if (!found) {
    found = [];
    for (const [name, times] of near) {
      if (!/^[a-z]/.test(name)) continue;
      found.push([name[0]?.toUpperCase() + name.slice(1), times]);
      const rest = /^(?:create|use)([A-Z]\w*)$/.exec(name)?.[1];
      if (rest) found.push([rest, times]);
    }
    startsOf.set(near, found);
  }
  return found;
}

/** How often a page names a type: by its own name, its component's for a
 *  props type, or a function whose name starts it. */
function timesNamed(type: string, near: PageNames | undefined): number {
  if (!near) return 0;
  let times = near.get(type) ?? 0;
  if (type.endsWith('Props'))
    times = Math.max(times, near.get(type.slice(0, -5)) ?? 0);
  for (const [start, n] of starts(near))
    if (type.startsWith(start)) times = Math.max(times, n);
  return times;
}

/** How plainly a page has a type in view (see above), the plainest 0:
 *  named, its component or a function that starts its name named (0); one
 *  of the document's types (1); documented on the page itself (2).
 *  Undefined when it is not in view. */
function viewOf(
  type: string,
  page: string,
  near: PageNames | undefined
): number | undefined {
  if (timesNamed(type, near) > 0) return 0;
  if (DOCUMENT_TYPES.includes(type)) return 1;
  if (nameIndex().get(type)?.page === page) return 2;
  return undefined;
}

/** Of the owners a page has in view, the one meant: the plainest in view;
 *  of those named, the one named most often, a component before its props
 *  type; of the document's, the first in `DOCUMENT_TYPES`; then the
 *  reference's order. `from` and `to` limit the plainness looked at. */
function chosen(
  owners: readonly string[],
  member: string,
  page: string,
  near: PageNames | undefined,
  from = 0,
  to = 2
): string | undefined {
  const all = nameIndex();
  for (let view = from; view <= to; view++) {
    const seen = owners.filter(type => viewOf(type, page, near) === view);
    if (seen.length === 0) continue;
    let order = seen.filter(
      type => !(type.endsWith('Props') && seen.includes(type.slice(0, -5)))
    );
    if (view === 0)
      order = [...order].sort(
        (x, y) => timesNamed(y, near) - timesNamed(x, near)
      );
    if (view === 1) order = DOCUMENT_TYPES.filter(type => seen.includes(type));
    const first = order[0] ?? seen[0];
    if (first) return all.get(`${first}.${member}`)?.href;
  }
  return undefined;
}

/** A dotted name whose first part is a value: its member's entry, where
 *  the first part names the owner. */
function linkThrough(
  name: string,
  page: string,
  near: PageNames | undefined
): string | undefined {
  const [first, member, more] = name.split('.');
  if (!(first && member) || more !== undefined) return undefined;
  const as = first[0]?.toUpperCase() + first.slice(1);
  const fit = ownersOf(member).filter(type => type === as || type.endsWith(as));
  // One owner fits the word: it is meant. Of several, the page must have
  // one in view.
  if (fit.length === 1) return nameIndex().get(`${fit[0]}.${member}`)?.href;
  return chosen(fit, member, page, near);
}

/**
 * Where a code name on `page` links to, or undefined: its entry, or for a
 * member named alone or reached through a value, the entry of the owner
 * the page has in view (see above). `near` is the names the page shows in
 * its code, where the caller has them.
 */
export function linkFor(
  code: string,
  page?: string,
  near?: PageNames
): string | undefined {
  const found = linkForName(code, page, near);
  if (found) return found;
  const name = nameIn(code);
  if (page && isRebuilt(page) && name?.includes('.') && /^[a-z]/.test(name))
    return linkThrough(name, page, near);
  return undefined;
}

/** Whether a name a page uses has an entry somewhere in the reference,
 *  whether or not the page has its owner in view: a name with an entry of
 *  its own, or a member, alone or after a value (`ctx.toCanvas`), that some
 *  type has. */
export function hasEntry(code: string): boolean {
  const name = nameIn(code);
  if (!name) return false;
  if (nameIndex().has(name)) return true;
  const member = name.split('.').at(-1)?.replace(/\(\)$/, '') ?? '';
  return ownersOf(member).length > 0;
}

function linkForName(
  code: string,
  page?: string,
  near?: PageNames
): string | undefined {
  const name = nameIn(code);
  if (!name || FOREIGN_NAMES.has(name)) return undefined;
  // Outside a rebuilt section only what reads as a name of the API is
  // linked: a plain word there may be a value, not the field it shares a
  // name with.
  const rebuilt = page ? isRebuilt(page) : false;
  if (page && !rebuilt && !looksLikeApi(code)) return undefined;
  const all = nameIndex();
  const section = page ? sectionOf(page) : '';
  // A package's own pages, in the reference or not yet rebuilt, link a
  // field named alone as that package's.
  const ownPage =
    page !== undefined &&
    (!rebuilt || /^\/docs\/(reference|packages)\//.test(page));
  if (page && section && ownPage) {
    const own = fields.find(f => f.section === section && f.name === name);
    const top = all.get(name);
    if (top && sectionOf(top.page) === section) return top.href;
    if (own) return own.entry.href;
  }
  const rebuiltPage = page && rebuilt && !name.includes('.') ? page : '';
  // On a rebuilt page a member of an owner the page names wins over a name
  // of the same spelling elsewhere: `run` on a page that names
  // `LayoutEngine` is its member, not the command line's `run`.
  const named = rebuiltPage
    ? chosen(ownersOf(name), name, rebuiltPage, near, 0, 0)
    : undefined;
  if (named) return named;
  const top = all.get(name)?.href;
  if (top) return top;
  if (!rebuiltPage) return undefined;
  return chosen(ownersOf(name), name, rebuiltPage, near, 1, 2);
}
