import { readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { asMarkdown, md, renderToMarkdown } from 'fumadocs-core/server';
import {
  type ComponentType,
  createElement,
  isValidElement,
  type ReactNode,
} from 'react';
import { KIND, pageOfEntry, readGroups, usedIn } from '~/components/api';
import {
  type CodeTab,
  HOST_WORDS,
  tabsFor,
  tabsOfEntry,
} from '~/components/example';
import { Lines } from '~/components/lines';
import { EntryTable, PackageTable } from '~/components/mdx';
import {
  CommandReference,
  FormatReference,
  HookReference,
  IconReference,
  PropsReference,
  ReadmeTable,
  RegistrySlots,
  ShapeReference,
  VariableReference,
  WarningReference,
} from '~/components/reference';
import { ReferenceHub } from '~/components/reference-area';
import { Source } from '~/components/source';
import { EXAMPLES } from '~/examples';
import { GALLERY } from '~/gallery/entries';
import { type CodeNote, readFile } from '~/lib/code-notation';
import { filesOfEntry } from '~/lib/example-files';
import { bindingName, keyGroups, keysOn, whatItDoes } from '~/lib/key-jobs';
import { describeData as describe, referenceData } from '~/lib/reference/data';
import { linkFor } from '~/lib/reference/names';
import { firstSentence, type TypeDoc } from '~/lib/reference/type-doc';
import { refId } from '~/lib/reference/words';
import {
  AREA_NAMES,
  KIND_NAMES,
  ROADMAP,
  ROADMAP_COLUMNS,
} from '~/lib/roadmap';
import { SITE } from '~/lib/site';
import { markdownHref } from './address';
import {
  block,
  cell,
  comment,
  memberTables,
  unionWords,
  words,
} from './api-tables';
import { codeBlock, codeWords, fence } from './fence';
import { referenceHome, referencePage } from './reference';

/*
 * The Markdown form of every component a docs page uses, for the page's
 * Markdown version. The framework writes the page's own Markdown as it is
 * authored and hands each component here with the props the page gave it
 * (`includeProcessedMarkdown` with `output: 'function'`); each returns
 * Markdown.
 *
 * - Examples print every file whole, in tab order, each under its name
 *   with its tag in words, then the lines the page tints and its notes.
 * - The API's signatures print as code and their parameters and fields
 *   as tables.
 * - The reference tables and the other components that draw plain HTML
 *   are drawn as they are on the page, function by function, and their
 *   HTML printed as Markdown, so their rows and headings are the page's.
 *   The few client components inside them (a code block, a pointer at
 *   lines) have a printer of their own below.
 *
 * A component the page uses with no Markdown form here stops the build:
 * add it to `MARKDOWN_COMPONENTS`, by its name in the MDX, or, for a
 * client component met inside another, to `CLIENT_PRINTERS`.
 */

/** What a printer knows of the page it prints for. */
interface PageContext {
  /** The page's address, such as `/docs/guides/diagram`. */
  page: string;
}

/** What a doc's parameters, fields, members and return value say. */
function body(doc: TypeDoc, page: string): string {
  const out: string[] = [];
  if (doc.params.length)
    out.push(`**Parameters:**\n\n${memberTables(doc.params, page)}`);
  if (doc.fields.length)
    out.push(
      `**${doc.kind === 'interface' ? 'Fields' : 'What it holds'}:**\n\n${memberTables(doc.fields, page)}`
    );
  if (doc.union.length)
    out.push(`**Its members:** ${unionWords(doc.union, doc.about, page)}`);
  if (doc.returns && !/^void$/.test(doc.returns.type))
    out.push(
      `**Returns:**\n\n${memberTables([{ ...doc.returns, name: 'returns' }], page)}`
    );
  return out.join('\n\n');
}

/** A function, component, hook or type with its types opened out. */
function signature({ of, entry }: { of: string; entry?: string }): string {
  const doc = describe(of, entry);
  const page = pageOfEntry(doc.entry);
  const head = of.split('.')[0] ?? of;
  const href = linkFor(head);
  return block(
    [
      fence(doc.signature, 'ts', of),
      doc.about ? comment(doc.about, page) : '',
      body(doc, page),
      href
        ? `[The entry for \`${head}\` in the reference](${markdownHref(href)})`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
  );
}

/** The reference entries of names exported by one entry. */
function apiEntries({
  entry,
  names,
  page,
  examples = {},
}: {
  entry: string;
  names: string[];
  page: string;
  examples?: Record<string, string>;
}): string {
  return block(
    names
      .map(name => {
        const doc = describe(name, entry);
        const isType = doc.kind === 'interface' || doc.kind === 'type';
        const file = examples[name];
        const used = usedIn(name, page);
        const example = file
          ? (() => {
              const lang = file.slice(file.lastIndexOf('.') + 1);
              const read = readFile(
                readFileSync(join(process.cwd(), 'examples', file), 'utf8'),
                lang,
                file
              );
              return `**Example:**\n\n${codeBlock({ code: read.code, lang, title: file })}`;
            })()
          : '';
        return [
          `### \`${name}\` (${KIND[doc.kind]})`,
          doc.about ? comment(doc.about, page) : 'No comment yet.',
          fence(
            `import ${isType ? 'type ' : ''}{ ${name} } from '${entry}';\n\n${doc.signature}`,
            'ts',
            entry
          ),
          body(doc, page),
          example,
          used.length
            ? `Used in ${used.map(p => `[${p.title}](${markdownHref(p.page)})`).join(', ')}.`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n');
      })
      .join('\n\n')
  );
}

/** The list at the top of a reference page of every entry on it. */
function apiIndex({ page }: { page: string }): string {
  const file = join(
    process.cwd(),
    'content/docs',
    `${page.replace(/^\/docs\//, '')}.mdx`
  );
  return block(
    readGroups(file)
      .map(group =>
        [
          `**${group.title}:**`,
          '',
          ...group.names.map(
            name =>
              `- [\`${name}\`](${markdownHref(`${page}#${refId('api', name)}`)}): ${words(firstSentence(describe(name).about), page)}`
          ),
        ].join('\n')
      )
      .join('\n\n')
  );
}

/** The names an entry's code exports for the package's own entries. */
function apiInternal({ entry }: { entry: string }): string {
  const names = referenceData().internal[entry] ?? [];
  if (!names.length) return '';
  return block(
    `The entry's code also exports, for the package's own other entries and left out of its published types: ${names.map(n => `\`${n}\``).join(', ')}. A host never needs them, and they may change in any release.`
  );
}

/* --------------------------------------------------------- examples */

/** A file's language, for its fence. */
function langOf(file: string): string {
  if (file.endsWith('.drawsmith.json')) return 'json';
  if (file.endsWith('.drawio')) return 'xml';
  return file.slice(file.lastIndexOf('.') + 1);
}

/** What a file's tag asks of the reader, in words. */
function tagWords(tag: CodeTab['tag'], standIn: string | undefined): string {
  if (standIn)
    return `stand-in: it is there so the example runs, replace it with ${standIn}`;
  if (tag === 'new') return 'new file';
  if (tag === 'changed') return 'changed: a file you have, changed to this';
  if (tag === 'add') return 'add these lines to your own file';
  return '';
}

/** One file of an example: its name and tag, the whole file, and what the
 *  page tints and notes in it. */
function exampleFile(
  name: string,
  path: string,
  tag: CodeTab['tag'],
  standIn: string | undefined
): string {
  const lang = langOf(name);
  const raw = readFileSync(join(process.cwd(), 'examples', path), 'utf8');
  const read = readFile(raw.replace(/\n$/, ''), lang, name);
  const said = tagWords(tag, standIn);
  const highlighted = [...read.highlighted].sort((a, b) => a - b);
  const added = [...read.added].sort((a, b) => a - b);
  return [
    `**\`${name}\`**${said ? `, ${said}` : ''}:`,
    fence(read.code, lang, name),
    added.length
      ? codeWords(read.code, { highlighted: added, label: 'Lines added' })
      : '',
    codeWords(read.code, {
      highlighted,
      notes: read.notes,
      label: tag === 'add' ? 'The lines to add' : 'The lines that matter',
    }),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Every tab of an example, in order: files whole, derived views (the
 *  document as Mermaid) through the code block's own printer. */
async function printTabs(
  tabs: CodeTab[],
  standIns: Map<string, string>,
  ctx: PageContext
): Promise<string> {
  const out: string[] = [];
  for (const tab of tabs)
    if (tab.file)
      out.push(
        exampleFile(tab.name, tab.file, tab.tag, standIns.get(tab.name))
      );
    else out.push(await toMarkdown(tab.block, ctx));
  return out.join('\n\n');
}

/** Where an example runs live: its gallery page, else the docs page. */
function liveAddress(name: string, page: string): string {
  const shown = GALLERY.find(g => g.example === name);
  return shown ? `${SITE.url}/examples/${shown.name}` : `${SITE.url}${page}`;
}

/** The files of the example's own folder that a Next.js entry's files
 *  import, outside `src/app` (or `own`, the folder of a TanStack Start
 *  entry's routes), by their paths in the folder: `src/App.tsx` for most,
 *  or the components and server files a page reads with. */
function importedByNext(
  tabs: CodeTab[],
  folder: string,
  own = 'src/app/'
): string[] {
  const root = join(process.cwd(), 'examples', folder);
  const found = new Set<string>();
  for (const tab of tabs) {
    if (!tab.file) continue;
    const at = join(process.cwd(), 'examples', tab.file);
    const raw = readFileSync(at, 'utf8');
    for (const [, spec] of raw.matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
      const base = normalize(join(dirname(at), spec as string));
      const file = ['', '.tsx', '.ts', '.json']
        .map(ext => base + ext)
        .find(path => statSync(path, { throwIfNoEntry: false })?.isFile());
      if (!file?.startsWith(`${root}/`)) continue;
      const inFolder = file.slice(root.length + 1);
      if (!inFolder.startsWith(own)) found.add(inFolder);
    }
  }
  return [...found].sort();
}

/** A list of file names as words: `a`, `a` and `b`, `a`, `b` and `c`. */
function namesInWords(files: readonly string[]): string {
  const named = files.map(f => `\`${f}\``);
  return named.length > 1
    ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`
    : (named[0] ?? '');
}

async function example(
  { name }: { name: string; open?: string },
  ctx: PageContext
): Promise<string> {
  const entry = EXAMPLES[name];
  if (!entry) throw new Error(`no example is named ${name}`);
  const tabs = await tabsOfEntry(name, entry);
  const standIns = new Map(
    filesOfEntry(entry)
      .filter(f => f.standIn)
      .map(f => [f.path, f.standIn as string])
  );
  if (entry.in && entry.host === 'server')
    return block(
      [
        `**On a server, code only: ${entry.title}.** These files run on your server, outside \`src/\`, and answer the requests the example above makes. They do not run on this page.`,
        await printTabs(tabs, standIns, ctx),
      ].join('\n\n')
    );
  if (entry.in && entry.host === 'vite')
    return block(
      [
        `**In a Vite app, code only: ${entry.title}.** These files are a React app made with Vite that calls the server code above. They do not run on this page.`,
        await printTabs(tabs, standIns, ctx),
      ].join('\n\n')
    );
  if (entry.in && entry.host === 'tanstack') {
    const imported = importedByNext(tabs, entry.in, 'src/routes/');
    const which = imported.length
      ? ` They import ${namesInWords(imported)}, which ${imported.length > 1 ? 'stay' : 'stays'} as ${imported.length > 1 ? 'they are' : 'it is'}.`
      : '';
    return block(
      [
        `**TanStack Start, code only: ${entry.title}.** These files go in a TanStack Start app made with its starter, under \`src/routes/\`.${which} They do not run on this page.`,
        await printTabs(tabs, standIns, ctx),
      ].join('\n\n')
    );
  }
  if (entry.in && EXAMPLES[entry.in]?.host === 'server')
    return block(
      [
        `**In Next.js, code only: ${entry.title}.** These files go in a Next.js app beside the server files above, which they import. They do not run on this page.`,
        await printTabs(tabs, standIns, ctx),
      ].join('\n\n')
    );
  if (entry.in) {
    const imported = importedByNext(tabs, entry.in);
    const app = `the same app as the example "${EXAMPLES[entry.in]?.title ?? entry.in}"`;
    const which =
      imported.length === 0
        ? `These files go in ${app}.`
        : imported.length === 1 && imported[0] === 'src/App.tsx'
          ? `These files go in ${app}, beside its \`src/App.tsx\`, which they import.`
          : `These files go in ${app}, and import its ${namesInWords(imported)}.`;
    return block(
      [
        `**In Next.js, code only: ${entry.title}.** ${which} Use them in place of \`index.html\`, \`src/main.tsx\` and \`vite.config.ts\`, which Next.js does not read. Every other file stays the same.`,
        await printTabs(tabs, standIns, ctx),
      ].join('\n\n')
    );
  }
  const host = entry.host ? ` (${HOST_WORDS[entry.host]})` : '';
  return block(
    [
      `**Example${host}: ${entry.title}.** Live, running ${entry.runs}, at <${liveAddress(name, ctx.page)}>.`,
      entry.try ? `What to try: ${entry.try}` : '',
      entry.full
        ? `Shown whole at [${entry.full.label}](${markdownHref(entry.full.href)}).`
        : '',
      `Its files, in order:`,
      await printTabs(tabs, standIns, ctx),
    ]
      .filter(Boolean)
      .join('\n\n')
  );
}

async function files(
  { names, title }: { names: string[]; title: string },
  ctx: PageContext
): Promise<string> {
  const tabs = await tabsFor(names);
  return block(
    `**${title}.** Code only: these files do not run on this page.\n\n${await printTabs(tabs, new Map(), ctx)}`
  );
}

async function renderedInScript(ctx: PageContext): Promise<string> {
  const tabs = await tabsFor(['render-svg.ts']);
  return block(
    `**An SVG string from a script.** It ran when the page was built, and the page shows the SVG it returned.\n\n${await printTabs(tabs, new Map(), ctx)}`
  );
}

/* ---------------------------------------- drawn components, as HTML */

const CLIENT_REFERENCE = Symbol.for('react.client.reference');
const MEMO = Symbol.for('react.memo');
const FORWARD_REF = Symbol.for('react.forward_ref');

/** Text inside a block of coloured code, and its tinted lines. */
function codeOf(node: ReactNode): { text: string; tinted: number[] } {
  const tinted: number[] = [];
  const walk = (n: ReactNode): string => {
    if (n === null || n === undefined || typeof n === 'boolean') return '';
    if (typeof n === 'string' || typeof n === 'number') return String(n);
    if (Array.isArray(n)) return n.map(walk).join('');
    if (!isValidElement(n)) return '';
    const props = n.props as Record<string, unknown>;
    const className = String(props.className ?? '');
    const line = Number(props['data-line']);
    if (/\bhighlighted\b/.test(className) && line) tinted.push(line);
    if (typeof n.type === 'string' && n.type === 'summary') return '';
    return walk(props.children as ReactNode);
  };
  return { text: walk(node), tinted };
}

/** The printers of the client components met inside drawn ones, by the
 *  name they are exported as. */
const CLIENT_PRINTERS: Record<
  string,
  (props: Record<string, unknown>, ctx: PageContext) => string
> = {
  CodeBlock(props) {
    const shown = codeOf(props.children as ReactNode);
    const code = typeof props.copy === 'string' ? props.copy : shown.text;
    const said = tagWords(
      props.tag as CodeTab['tag'],
      props.standIn as string | undefined
    );
    const title = props.title as string | undefined;
    return block(
      [
        said && title ? `**\`${title}\`**, ${said}:` : '',
        codeBlock({
          code,
          lang: String(props.language ?? ''),
          ...(title ? { title } : {}),
          highlighted: shown.tinted.sort((a, b) => a - b),
          notes: (props.notes as CodeNote[] | undefined) ?? [],
        }),
      ]
        .filter(Boolean)
        .join('\n\n')
    );
  },
  // The notes are listed under their block by the block's printer.
  NoteMarker: () => '',
  LinesButton: props => `\`${String(props.file)}\`, ${String(props.said)}`,
  KeyTable: () => keyTable(),
  Roadmap: () => roadmap(),
};

/** The name a client component is exported as, or undefined for a
 *  component that is not one. */
function clientName(type: unknown): string | undefined {
  const ref = type as { $$typeof?: symbol; $$id?: string } | null;
  if (!ref || ref.$$typeof !== CLIENT_REFERENCE) return undefined;
  const id = ref.$$id ?? '';
  return id.slice(id.lastIndexOf('#') + 1) || 'default';
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

/**
 * A drawn component's output with every function component called, so
 * only HTML elements and Markdown text are left: what
 * `renderToMarkdown` prints. Links are made absolute, hidden elements
 * left out, and client components printed by `CLIENT_PRINTERS`.
 */
async function resolve(node: unknown, ctx: PageContext): Promise<ReactNode> {
  if (node === null || node === undefined || typeof node === 'boolean')
    return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (isThenable(node)) return resolve(await node, ctx);
  if (!isValidElement(node)) {
    if (typeof node === 'object' && Symbol.iterator in node)
      return Promise.all(
        [...(node as Iterable<unknown>)].map(n => resolve(n, ctx))
      );
    return null;
  }
  const type = node.type as unknown;
  const props = node.props as Record<string, unknown>;
  if (typeof type === 'string') {
    if (props.hidden) return null;
    const next: Record<string, unknown> = {
      ...props,
      children: await resolve(props.children, ctx),
    };
    if (type === 'a' && typeof props.href === 'string')
      next.href = markdownHref(
        props.href.startsWith('#') ? `${ctx.page}${props.href}` : props.href
      );
    delete next.dangerouslySetInnerHTML;
    return createElement(type, next);
  }
  if (typeof type === 'symbol') return resolve(props.children, ctx);
  const client = clientName(type);
  if (client !== undefined) {
    const printer = CLIENT_PRINTERS[client];
    if (printer) return printer(props, ctx);
    // A link (Next's, or any other client link) is printed as a link.
    if (typeof props.href === 'string')
      return resolve(createElement('a', props), ctx);
    throw new Error(
      `the Markdown version has no printer for the client component ${client}: add it to CLIENT_PRINTERS in lib/markdown/components.tsx`
    );
  }
  const special = type as {
    $$typeof?: symbol;
    type?: unknown;
    render?: unknown;
  };
  if (special?.$$typeof === MEMO)
    return resolve(createElement(special.type as ComponentType, props), ctx);
  if (special?.$$typeof === FORWARD_REF && typeof special.render === 'function')
    return resolve(
      (special.render as (p: unknown, r: null) => ReactNode)(props, null),
      ctx
    );
  if (typeof type === 'function')
    return resolve((type as (p: unknown) => unknown)(props), ctx);
  throw new Error('the Markdown version met an element it cannot print');
}

/** A drawn component, or any React output, as Markdown. */
async function toMarkdown(node: ReactNode, ctx: PageContext): Promise<string> {
  return block(await renderToMarkdown(await resolve(node, ctx)));
}

/** A component the page draws as HTML, printed from that HTML. */
function drawn(component: ComponentType<never>) {
  return (props: Record<string, unknown>, ctx: PageContext) =>
    toMarkdown(createElement(component, props as never), ctx);
}

/* ------------------------------------- client components, from data */

/** The default key bindings, by job, as the keys page lists them. */
function keyTable(): string {
  return block(
    keyGroups()
      .map(({ job, rows }) =>
        [
          `## ${job.title}`,
          job.about,
          [
            '| Mac, iPhone and iPad | Windows, Linux and the rest | What it does | Binding |',
            '| --- | --- | --- | --- |',
            ...rows.map(({ b }) => {
              const apple = keysOn(b, 'apple');
              const other = keysOn(b, 'other');
              const notes = `${b.when === 'always' ? ', also in a text field' : ''}${b.repeat ? ', repeats when held' : ''}`;
              return `| ${apple ? `\`${cell(apple)}\`` : 'not bound'} | ${other ? `\`${cell(other)}\`` : 'not bound'} | ${cell(whatItDoes(b))} | \`${cell(bindingName(b))}\`${notes} |`;
            }),
          ].join('\n'),
        ].join('\n\n')
      )
      .join('\n\n')
  );
}

/** What is known and planned, column by column. */
function roadmap(): string {
  return block(
    ROADMAP_COLUMNS.map(column => {
      const items = ROADMAP.filter(i => i.status === column.status);
      return [
        `## ${column.title} (${items.length})`,
        column.note,
        ...items.map(i =>
          [
            `### ${i.title}`,
            `${KIND_NAMES[i.kind]}, ${AREA_NAMES[i.area]}. ${i.description}`,
            i.links?.length
              ? i.links
                  .map(l => `[${l.label}](${markdownHref(l.href)})`)
                  .join(', ')
              : '',
          ]
            .filter(Boolean)
            .join('\n\n')
        ),
      ].join('\n\n');
    }).join('\n\n')
  );
}

/* --------------------------------------------- the components, by name */

type Printer = (
  props: Record<string, unknown>,
  ctx: PageContext
) => string | Promise<string>;

/** Every component a docs page may use, by its name in the MDX, with its
 *  Markdown form. */
export const MARKDOWN_COMPONENTS: Record<string, Printer> = {
  Example: (props, ctx) => example(props as { name: string }, ctx),
  Files: (props, ctx) =>
    files(props as { names: string[]; title: string }, ctx),
  RenderedInScript: (_props, ctx) => renderedInScript(ctx),
  Signature: props => signature(props as { of: string; entry?: string }),
  ApiEntries: props =>
    apiEntries(
      props as {
        entry: string;
        names: string[];
        page: string;
        examples?: Record<string, string>;
      }
    ),
  ApiIndex: props => apiIndex(props as { page: string }),
  ApiInternal: props => apiInternal(props as { entry: string }),
  // Marks where a part of a guide starts, for the site's check. Nothing to
  // read.
  Part: () => '',
  Note: async props =>
    md.linePrefix('> ')`**Note:** ${props.children as ReactNode}`,
  Source: drawn(Source),
  // Inside a sentence: printed in its place, with no lines round it.
  Lines: async (props, ctx) =>
    (
      await renderToMarkdown(
        await resolve(createElement(Lines, props as never), ctx)
      )
    ).trim(),
  PackageTable: drawn(PackageTable),
  EntryTable: drawn(EntryTable),
  FormatReference: drawn(FormatReference),
  CommandReference: drawn(CommandReference),
  HookReference: drawn(HookReference),
  IconReference: drawn(IconReference),
  PropsReference: drawn(PropsReference),
  ReadmeTable: drawn(ReadmeTable),
  RegistrySlots: drawn(RegistrySlots),
  ShapeReference: drawn(ShapeReference),
  VariableReference: drawn(VariableReference),
  WarningReference: drawn(WarningReference),
  // The reference area: its home and pages from the reference model, a
  // package's hub (its install line, entry points and pages) as drawn.
  ReferenceHome: () => referenceHome(),
  ReferenceHub: drawn(ReferenceHub),
  ReferencePage: (props, ctx) =>
    referencePage(props as { pkg: string; page: string }, async extra => {
      if (extra === 'editor-slots') return drawn(RegistrySlots)({}, ctx);
      if (extra === 'icon-list')
        return `## Every icon, drawn\n\n${await drawn(IconReference)({}, ctx)}`;
      throw new Error(
        `the Markdown version cannot print the reference page's ${extra}: add it to ReferencePage in lib/markdown/components.tsx`
      );
    }),
  // Sends an old anchor to its new entry by script: nothing to read.
  KeyTable: () => keyTable(),
  Roadmap: () => roadmap(),
};

/**
 * The components to render a page's Markdown with, for the page at
 * `page`. Each opts into Markdown and prints its own. A name the page
 * uses that is not here throws, so a new component cannot vanish from
 * the Markdown unseen.
 */
export function markdownComponents(
  page: string
): Record<string, ComponentType> {
  const ctx: PageContext = { page };
  const made: Record<string, ComponentType> = {};
  for (const [name, printer] of Object.entries(MARKDOWN_COMPONENTS)) {
    const component = async (props: Record<string, unknown>) => {
      asMarkdown();
      return printer(props, ctx);
    };
    component.displayName = name;
    made[name] = component as unknown as ComponentType;
  }
  return new Proxy(made, {
    get(target, key) {
      if (typeof key !== 'string' || key in target)
        return target[key as string];
      if (/^[A-Z]/.test(key))
        throw new Error(
          `${page}: the component ${key} has no Markdown form: add it to MARKDOWN_COMPONENTS in lib/markdown/components.tsx`
        );
      return undefined;
    },
  });
}
