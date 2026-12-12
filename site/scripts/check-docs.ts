// The site check's assertions about the docs pages themselves: that they
// speak to a reader who installed the packages, and that every reference
// page made from the code lists all of what the code has.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BUILTIN_SHAPES, COERCE_CODES } from '@drawsmith/core';
import { DRAWIO_WARNING_CODES } from '@drawsmith/core/drawio';
import { DRAWIO_WRITE_WARNING_CODES } from '@drawsmith/core/drawio/write';
import { BUILTIN_COMMANDS, OP_CODES } from '@drawsmith/core/edit';
import { LAYOUT_CODES } from '@drawsmith/core/layout';
import { MERMAID_WRITE_WARNING_CODES } from '@drawsmith/core/mermaid/write';
import { PLANTUML_WARNING_CODES } from '@drawsmith/core/plantuml';
import { ISSUE_CODES } from '@drawsmith/core/validate';
import * as viewer from '@drawsmith/react';
import * as editing from '@drawsmith/react/edit';
import { isHidden } from '../lib/hidden.ts';
import {
  NEXT_HEADING,
  NEXT_SECTION_PAGES,
  type PageHost,
  SERVER_LEADS,
  VITE_HEADING,
} from '../lib/hosts.ts';
import { CODE_LISTS, readCodes } from '../lib/reference/codes.ts';
import { referenceData } from '../lib/reference/data.ts';
import { refId } from '../lib/reference/ids.ts';
import {
  FORMAT_SECTIONS,
  type JsonSchema,
  VALUE_TYPES,
} from '../lib/reference/sections.ts';

const HERE = join(import.meta.dir, '..');
const ROOT = join(HERE, '..');

/** Every file under `dir` whose name ends in `ending`. */
function filesIn(dir: string, ending: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesIn(path, ending);
    return entry.name.endsWith(ending) ? [path] : [];
  });
}

/* ------------------------------------------- a published beta's voice */

/** Words that only make sense inside a clone of the repository: a command
 *  run in one of its folders, a dev server's address or port, or the
 *  repository named as the reader's. */
export const CLONE_ONLY: readonly { pattern: RegExp; what: string }[] = [
  { pattern: /bun run --cwd/, what: 'a command run in a folder of a clone' },
  { pattern: /localhost/i, what: 'a local address' },
  { pattern: /\bport 31\d\d\b/i, what: 'a dev server port' },
  { pattern: /the repository['’]s\b/i, what: 'the repository as the reader’s' },
];

/** The languages of shell fences, whose lines a reader runs. */
const SHELL = /^```(?:sh|bash|shell|zsh|npm|console)\b/;

/**
 * What an MDX page says that a reader who installed the packages from npm
 * could not follow, in its prose (as `prose` gives it) and in its shell
 * fences, as `file: what in "line"`.
 */
export function cloneOnlyWords(
  content: string,
  prose: (source: string) => string[]
): string[] {
  const found: string[] = [];
  for (const file of filesIn(content, '.mdx')) {
    const source = readFileSync(file, 'utf8');
    const lines = [...prose(source)];
    let shell = false;
    for (const line of source.split('\n')) {
      if (line.startsWith('```')) {
        shell = !shell && SHELL.test(line);
        continue;
      }
      if (shell) lines.push(line);
    }
    for (const line of lines)
      for (const rule of CLONE_ONLY)
        if (rule.pattern.test(line))
          found.push(
            `${relative(HERE, file)}: ${rule.what} in "${line.trim()}"`
          );
  }
  return found;
}

/* ------------------------------------------ the reference is complete */

/** The ids a page's HTML holds, and its `data-*` values of one name. */
function idsIn(html: string): Set<string> {
  return new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1] ?? ''));
}

function fromAttribute(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function dataIn(html: string, name: string): string[] {
  return [...html.matchAll(new RegExp(`\\sdata-${name}="([^"]*)"`, 'g'))].map(
    m => fromAttribute(m[1] ?? '')
  );
}

/** One reference page and what is missing from it. */
export interface ReferenceGap {
  page: string;
  /** How many things the page must list. */
  expected: number;
  missing: string[];
}

/**
 * Each reference page made from the code, held to the code it is made
 * from: every field of the JSON Schema, every built-in command, every hook
 * either entry exports, every built-in shape, every default key binding,
 * every variable `theme.css` sets and every stable code. A thing the code
 * has and the page lacks is listed by name.
 */
export function referenceGaps(pages: Map<string, string>): ReferenceGap[] {
  const out: ReferenceGap[] = [];
  const page = (path: string) => pages.get(path) ?? '';
  const byId = (path: string, wanted: string[]): ReferenceGap => {
    const ids = idsIn(page(path));
    return {
      page: path,
      expected: wanted.length,
      missing: wanted.filter(id => !ids.has(id)),
    };
  };

  // The format: every field of every object, and every definition shown.
  const schema = JSON.parse(
    readFileSync(join(ROOT, 'packages/core/dist/schema.json'), 'utf8')
  ) as JsonSchema;
  const defs = schema.$defs ?? {};
  const fields = FORMAT_SECTIONS.flatMap(section => {
    const def = section.def ? defs[section.def] : schema;
    return Object.keys(def?.properties ?? {}).map(name =>
      refId('field', section.id, name)
    );
  });
  const shown = new Set([
    ...FORMAT_SECTIONS.flatMap(s => (s.def ? [s.def] : [])),
    ...VALUE_TYPES,
  ]);
  const format = byId('/docs/reference/document-format', [
    ...fields,
    ...VALUE_TYPES.map(name => refId('value', name)),
  ]);
  format.missing.push(
    ...Object.keys(defs)
      .filter(name => !shown.has(name))
      .map(name => `the definition ${name}`)
  );
  out.push(format);

  out.push(
    byId(
      '/docs/reference/command-list',
      Object.keys(BUILTIN_COMMANDS).map(name => refId('command', name))
    )
  );

  // The hooks the entries publish: a hook their code exports for the
  // package's own other entries is left out of their types, and of the
  // reference.
  const published = new Set(
    referenceData().model.packages.flatMap(p =>
      p.pages.flatMap(page =>
        page.groups.flatMap(g => g.items.map(i => i.name))
      )
    )
  );
  for (const [path, entry] of [
    ['/docs/reference/react/drawing', viewer],
    ['/docs/reference/react-edit/hooks', editing],
  ] as const)
    out.push(
      byId(
        path,
        Object.keys(entry).filter(
          name => /^use[A-Z]/.test(name) && published.has(name)
        )
      )
    );

  out.push(
    byId(
      '/docs/reference/shape-list',
      BUILTIN_SHAPES.map(name => refId('shape', name))
    )
  );

  // Keys: every binding once, by its keys and its name.
  const listed = dataIn(page('/docs/reference/keys'), 'binding');
  const bindings = editing.DEFAULT_BINDINGS.map(
    b => `${b.keys} ${editing.bindingName(b)}`
  );
  const left = [...listed];
  const missingKeys: string[] = [];
  for (const b of bindings) {
    const at = left.indexOf(b);
    if (at < 0) missingKeys.push(b);
    else left.splice(at, 1);
  }
  out.push({
    page: '/docs/reference/keys',
    expected: bindings.length,
    missing: missingKeys,
  });

  // Variables: every one theme.css sets.
  const css = readFileSync(join(ROOT, 'packages/core/dist/theme.css'), 'utf8');
  const variables = [
    ...new Set(
      [...css.matchAll(/(--drawsmith-[a-z0-9-]+)\s*:/g)].map(m => m[1] ?? '')
    ),
  ];
  const onPage = new Set(
    dataIn(page('/docs/reference/theme-variables'), 'variable')
  );
  out.push({
    page: '/docs/reference/theme-variables',
    expected: variables.length,
    missing: variables.filter(v => !onPage.has(v)),
  });

  // Warnings: every code of every list, from the arrays the packages
  // export, and Mermaid's two lists from where each is declared.
  const exported: Record<string, readonly string[]> = {
    'mermaid-write': MERMAID_WRITE_WARNING_CODES,
    plantuml: PLANTUML_WARNING_CODES,
    drawio: DRAWIO_WARNING_CODES,
    'drawio-write': DRAWIO_WRITE_WARNING_CODES,
    layout: LAYOUT_CODES,
    coerce: COERCE_CODES,
    validate: ISSUE_CODES,
    ops: OP_CODES,
  };
  const codes = CODE_LISTS.flatMap(list =>
    (exported[list.id] ?? readCodes(list).map(c => c.code)).map(
      code => `${list.id}:${code}`
    )
  );
  const shownCodes = new Set(dataIn(page('/docs/reference/warnings'), 'code'));
  out.push({
    page: '/docs/reference/warnings',
    expected: codes.length,
    missing: codes.filter(c => !shownCodes.has(c)),
  });
  return out;
}

/* ------------------------------------------------- the docs' structure */

/** Whether a built page is an old address, which only leads on. */
export function isForwarder(html: string): boolean {
  return /data-moved-to="/.test(html);
}

/** The links of a built page's sidebar list, and of its area tabs, by
 *  their addresses, planned pages left out. */
function sidebarOf(html: string): { tabs: string[]; list: string[] } {
  const nav = /<nav id="docs-nav"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';
  const tabs = /<ul class="area-switch"[\s\S]*?<\/ul>/.exec(nav)?.[0] ?? '';
  const list = nav.slice(nav.indexOf('class="side-list"'));
  const hrefs = (part: string) =>
    [...part.matchAll(/<a\b([^>]*)>/g)]
      .filter(m => !/class="soon"/.test(m[1] ?? ''))
      .map(m => /href="([^"#]+)/.exec(m[1] ?? '')?.[1] ?? '');
  return { tabs: hrefs(tabs), list: hrefs(list) };
}

/**
 * What is out of place in the docs' structure: a docs page that is in no
 * area's list or in more than one place, a sidebar link to no page or to
 * an old address, a page whose own sidebar is not its area's list, or a
 * previous or next link that leaves its area anywhere but from its last
 * page to the next area's first.
 */
export function structureProblems(pages: Map<string, string>): {
  areas: number;
  pages: number;
  problems: string[];
} {
  const found: string[] = [];
  const docs = [...pages].filter(
    ([path, html]) =>
      (path === '/docs' || path.startsWith('/docs/')) && !isForwarder(html)
  );
  const first = pages.get('/docs') ?? '';
  const tabs = sidebarOf(first).tabs;
  // Each area's list, read from the page its tab leads to.
  const lists = new Map<string, string[]>();
  for (const tab of tabs) {
    const html = pages.get(tab);
    if (!tab.startsWith('/docs')) {
      if (!html) found.push(`the tab to ${tab} leads to no page`);
      continue;
    }
    if (!html) {
      found.push(`the tab to ${tab} leads to no page`);
      continue;
    }
    lists.set(tab, sidebarOf(html).list);
  }
  const homes = new Map<string, number>();
  for (const [tab, list] of lists)
    for (const href of list) {
      homes.set(href, (homes.get(href) ?? 0) + 1);
      const html = pages.get(href);
      if (!html) found.push(`${tab}'s list links ${href}, no page`);
      else if (isForwarder(html))
        found.push(`${tab}'s list links the old address ${href}`);
    }
  for (const [path] of docs) {
    // A hidden page is in no list, by design.
    if (isHidden(path)) continue;
    const times = homes.get(path) ?? 0;
    if (times !== 1)
      found.push(`${path} is listed ${times} times in the areas' lists`);
  }
  // Each page shows its own area's list, and its neighbours are in it.
  const areaOf = (path: string) =>
    [...lists].find(([, list]) => list.includes(path))?.[0];
  for (const [path, html] of docs) {
    if (isHidden(path)) continue;
    const tab = areaOf(path);
    if (!tab) continue;
    const list = lists.get(tab) ?? [];
    const own = sidebarOf(html);
    if (own.list.join(' ') !== list.join(' '))
      found.push(`${path} does not show its area's whole list`);
    if (own.tabs.join(' ') !== tabs.join(' '))
      found.push(`${path} has other tabs`);
    const pager = /<nav class="pager"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';
    const next = /<a class="next" href="([^"]+)"/.exec(pager)?.[1];
    const previous = /<a href="([^"]+)"/.exec(pager)?.[1];
    const at = list.indexOf(path);
    const wantNext =
      at < list.length - 1 ? list[at + 1] : tabs[tabs.indexOf(tab) + 1];
    const wantPrevious = at > 0 ? list[at - 1] : undefined;
    if (next !== wantNext)
      found.push(
        `${path}: next is ${next ?? 'none'}, not ${wantNext ?? 'none'}`
      );
    if (previous !== wantPrevious)
      found.push(
        `${path}: previous is ${previous ?? 'none'}, not ${wantPrevious ?? 'none'}`
      );
  }
  return { areas: tabs.length, pages: docs.length, problems: found };
}

/** What one old address of `lib/moved.ts` must do: lead to `to`, with
 *  every old anchor it names landing on an element of its page. */
export interface MovedLine {
  from: string;
  to: string;
}

/**
 * What is wrong with the old addresses: one that is not built as a page
 * that leads on, leads elsewhere than its line says, leads to an old
 * address or to no page, or names an anchor its page does not have.
 */
export function movedProblems(
  pages: Map<string, string>,
  moved: readonly MovedLine[]
): string[] {
  const found: string[] = [];
  const idsOf = (html: string) =>
    new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  const lands = (where: string, address: string) => {
    const [path = '', hash] = address.split('#');
    const html = pages.get(path);
    if (!html) return found.push(`${where} lands on ${address}, no page`);
    if (isForwarder(html))
      return found.push(`${where} lands on ${address}, an old address`);
    if (hash && !idsOf(html).has(decodeURIComponent(hash)))
      found.push(`${where} lands on ${address}, no such id`);
  };
  const froms = new Set(moved.map(m => m.from));
  if (froms.size !== moved.length) found.push('an old address is listed twice');
  for (const line of moved) {
    const html = pages.get(line.from);
    if (!html) {
      found.push(`${line.from} is not built`);
      continue;
    }
    if (!isForwarder(html)) {
      found.push(`${line.from} is a page, not an old address`);
      continue;
    }
    const to = /data-moved-to="([^"]+)"/.exec(html)?.[1];
    if (to !== line.to)
      found.push(`${line.from} leads to ${to}, not ${line.to}`);
    if (!html.includes(`http-equiv="refresh" content="0; url=${line.to}"`))
      found.push(`${line.from} has no refresh to ${line.to}`);
    lands(line.from, line.to);
    const anchors = JSON.parse(
      (/data-moved-anchors="([^"]*)"/.exec(html)?.[1] ?? '{}')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
    ) as Record<string, string>;
    for (const [id, address] of Object.entries(anchors))
      lands(`${line.from}#${id}`, address);
  }
  return found;
}

/** Built pages that name a machine's own folders, which a type written
 *  from a declaration file could carry. */
export function machinePaths(pages: Map<string, string>): string[] {
  return [...pages]
    .filter(([, html]) =>
      /\/Users\/|\/home\/[a-z]|[A-Z]:\\\\Users|file:\/\//.test(html)
    )
    .map(([path]) => path);
}

/* --------------------------------------------- code in the new areas */

/** The folder an example's files are in: its own, or for a code-only
 *  entry (`<name>-next`, `<name>-server`, `<name>-tanstack`, with `in:
 *  '<name>'`) the folder
 *  of the example it belongs to. */
function folderIn(examples: string, name: string): string {
  if (existsSync(join(examples, name))) return name;
  const owner = name.replace(/-(next|server|tanstack|vite)$/, '');
  return existsSync(join(examples, owner)) ? owner : name;
}

/** The pages written to the rule for code on a page, by their files
 *  under `content/docs`: every example is a real file of `site/examples`,
 *  and a fence is only a few kinds of thing. A page joins this list when
 *  it is written again in the pattern of these. A page not yet written
 *  may be listed, and is held once it is there. */
export const CODE_RULE_PAGES: readonly string[] = [
  'index.mdx',
  'learn/docs-for-assistants.mdx',
  'learn/show-a-diagram.mdx',
  'learn/save-to-your-server.mdx',
  'learn/use-a-document.mdx',
  'learn/ready-made-editor.mdx',
  'learn/edit.mdx',
  'learn/export.mdx',
  'learn/how-it-works.mdx',
  'learn/document.mdx',
  'learn/editing-model.mdx',
  'learn/formats.mdx',
  'learn/stability.mdx',
  'learn/glossary.mdx',
  'learn/troubleshooting.mdx',
  'guides/ready-made-editor.mdx',
  'guides/pages.mdx',
  // Written by their builders, held to the rule from their first commit.
  'learn/nextjs.mdx',
  'guides/editor-shadcn.mdx',
  'guides/editor-ariakit.mdx',
  'guides/editor-uisdk.mdx',
  'guides/mind-maps.mdx',
  'guides/sequence-diagrams.mdx',
  'guides/requirement-diagrams.mdx',
  'guides/timelines.mdx',
  'guides/journeys.mdx',
  'guides/kanban-boards.mdx',
  'guides/c4.mdx',
  'guides/diagram.mdx',
  'guides/phone.mdx',
  'guides/from-your-data.mdx',
  'guides/server.mdx',
  'guides/model-output.mdx',
  'guides/markdown.mdx',
  'guides/custom-nodes.mdx',
  'guides/live-status.mdx',
  'guides/large-diagrams.mdx',
  'guides/accessibility.mdx',
  'reference/custom-viewer.mdx',
  'guides/workflow-builder.mdx',
  'guides/workflow-run.mdx',
  'guides/workflow-steps.mdx',
  'guides/workflow-connections.mdx',
  'guides/workflow-live.mdx',
  'guides/workflow-save.mdx',
  'guides/kinds.mdx',
  'guides/kind-look.mdx',
  'guides/kind-moves.mdx',
  'guides/kind-adding.mdx',
  'guides/kind-commands.mdx',
  'guides/kind-text.mdx',
  'guides/kind-testing.mdx',
  'guides/kind-extend.mdx',
  'guides/layout.mdx',
  'guides/custom-layout.mdx',
  'guides/layout-dagre.mdx',
  'guides/layout-d3-hierarchy.mdx',
  'guides/layout-elk.mdx',
  'guides/layout-d3-force.mdx',
  'guides/edges.mdx',
  'guides/rotate.mdx',
  'guides/several-diagrams.mdx',
  'guides/trees.mdx',
  'guides/icons.mdx',
  'guides/custom-shapes.mdx',
  'guides/rtl.mdx',
  'guides/theme.mdx',
  'guides/fonts.mdx',
  'guides/own-editor.mdx',
  'guides/save-and-load.mdx',
  'guides/permissions.mdx',
  'guides/shortcuts.mdx',
  'guides/translate.mdx',
  'guides/context-menu.mdx',
  'guides/floating.mdx',
  'guides/extensions.mdx',
  'guides/change-in-code.mdx',
  'guides/check.mdx',
  'guides/no-react.mdx',
  'guides/editor-panels.mdx',
  'guides/editor-export.mdx',
  'guides/editor-style.mdx',
  'reference/index.mdx',
  'reference/document-format.mdx',
  'reference/command-list.mdx',
  'reference/shape-list.mdx',
  'reference/theme-variables.mdx',
  'reference/warnings.mdx',
  'reference/export-limits.mdx',
  'reference/keys.mdx',
  'reference/extensions.mdx',
  'reference/editor-templates.mdx',
  'guides/files.mdx',
  'guides/export-browser.mdx',
  'guides/export-server.mdx',
  'guides/export-pdf.mdx',
  'guides/export-fidelity.mdx',
  'guides/cli.mdx',
  'guides/ci.mdx',
];

/** The languages of a fence a reader runs in a terminal. */
const SHELL_LANGS = new Set(['sh', 'bash', 'shell', 'zsh', 'npm', 'console']);

/** The languages a single config key may be written in. */
const CONFIG_LANGS = new Set([
  'json',
  'jsonc',
  'js',
  'mjs',
  'ts',
  'yaml',
  'yml',
  'toml',
]);

/**
 * What a bare fence on a page in the new areas may hold: a shell command,
 * a single config key added to a file the reader has, a type shape of five
 * lines or fewer, or a diagram the page draws. Anything else is an
 * example's file, shown by `<Example>` or `<Files>`. Gives the reason a
 * fence is not allowed, or null.
 */
export function fenceProblem(
  lang: string,
  meta: string,
  body: readonly string[]
): string | null {
  const lines = body.filter(l => l.trim());
  if (SHELL_LANGS.has(lang)) return null;
  if ((lang === 'mermaid' || lang === 'drawsmith') && !/\bnodraw\b/.test(meta))
    return null;
  if (
    lines.length <= 5 &&
    /^(?:export\s+)?(?:interface|type)\s/.test(lines[0]?.trim() ?? '')
  )
    return null;
  const keys = lines.filter(l => /^\s*["']?[\w@./-]+["']?\s*[:=]/.test(l));
  if (CONFIG_LANGS.has(lang) && lines.length <= 3 && keys.length === 1)
    return null;
  return `a ${lang || 'plain'} fence of ${lines.length} lines`;
}

/**
 * Code on the pages written to the rule that it does not allow: a fence
 * that is not one of `fenceProblem`'s kinds, and `<Source>` with a line
 * range, which shows a fragment out of its file. The other pages are not
 * held to it until they are written again.
 */
export function codeRuleProblems(content: string): string[] {
  const found: string[] = [];
  for (const file of CODE_RULE_PAGES.map(page => join(content, page))) {
    // A page listed before it is written is held once it is there.
    if (!existsSync(file)) continue;
    const name = relative(HERE, file);
    const lines = readFileSync(file, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const open = /^\s*(`{3,}|~{3,})([\w-]*)\s*(.*)$/.exec(lines[i] ?? '');
      if (open) {
        const fence = open[1] ?? '```';
        const start = i;
        const body: string[] = [];
        for (i++; i < lines.length; i++) {
          if ((lines[i] ?? '').trim().startsWith(fence)) break;
          body.push(lines[i] ?? '');
        }
        const problem = fenceProblem(open[2] ?? '', open[3] ?? '', body);
        if (problem) found.push(`${name}:${start + 1}: ${problem}`);
        continue;
      }
      if (/<Source\b[^>]*\bfrom=/.test(lines[i] ?? ''))
        found.push(`${name}:${i + 1}: <Source> with a line range`);
    }
  }
  return found;
}

/* ------------------------------------------- imports a reader can resolve */

/** The import paths a file names: `from '…'`, a bare `import '…'`, and
 *  `import('…')`. */
function importsOf(text: string): string[] {
  return [
    ...text.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g),
    ...text.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
    ...text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
  ].map(m => m[1] ?? '');
}

/**
 * Imports in the code the docs pages show, read from each page's Markdown
 * in the build (`out`), that go through an alias of the site's
 * `tsconfig.json`, which a reader's app does not have. A reader has
 * `@/components/lineweight/...` once the copy command has run, and `@/`
 * names a file of their own, so an import through `@/` is allowed only
 * into `components/lineweight/` or to a file the same page shows. Every
 * other alias (one into an example app's sources, say) names files no
 * reader has.
 */
export function aliasImportProblems(out: string): {
  count: number;
  problems: string[];
} {
  const config = JSON.parse(
    readFileSync(join(HERE, 'tsconfig.json'), 'utf8')
  ) as { compilerOptions?: { paths?: Record<string, unknown> } };
  const aliases = Object.keys(config.compilerOptions?.paths ?? {}).map(key =>
    key.replace(/\*$/, '')
  );
  const problems: string[] = [];
  let count = 0;
  const docs = join(out, 'docs');
  if (!existsSync(docs)) return { count, problems: [`no ${docs}`] };
  for (const file of filesIn(docs, '.md')) {
    const text = readFileSync(file, 'utf8');
    const blocks = [
      ...text.matchAll(/^(`{3,})[\w-]*([^\n]*)\n([\s\S]*?)^\1\s*$/gm),
    ];
    const own = new Set(
      blocks.flatMap(m => {
        const title = /title="([^"]+)"/.exec(m[2] ?? '')?.[1];
        return title ? [title.replace(/\.(tsx?|jsx?|json|css)$/, '')] : [];
      })
    );
    for (const block of blocks) {
      for (const spec of importsOf(block[3] ?? '')) {
        count++;
        if (!aliases.some(alias => spec.startsWith(alias))) continue;
        if (spec.startsWith('@/components/lineweight/')) continue;
        if (spec.startsWith('@/') && own.has(spec.slice(2))) continue;
        problems.push(
          `${relative(out, file)} shows an import of '${spec}', through an alias a reader's app does not have`
        );
      }
    }
  }
  return { count, problems };
}

/* --------------------------------------------- pointers at marked lines */

/**
 * Every `<Lines>` on every page, held to its example: the file is there
 * and holds the mark named. A folder example's files are in the folder
 * named as the example, by the reader's path; another example's files
 * are in `site/examples` by name.
 */
export function linesProblems(
  content: string,
  examples: string,
  read: (
    text: string,
    where: string
  ) => { marks: ReadonlyMap<string, readonly number[]> }
): { count: number; problems: string[] } {
  const problems: string[] = [];
  let count = 0;
  for (const file of filesIn(content, '.mdx')) {
    const source = readFileSync(file, 'utf8');
    for (const m of source.matchAll(/<Lines\b([^>]*)\/>/g)) {
      count++;
      const attr = (key: string) =>
        new RegExp(`\\b${key}=['"]([^'"]+)['"]`).exec(m[1] ?? '')?.[1];
      const example = attr('example');
      const shown = attr('file');
      const mark = attr('mark');
      const where = `${relative(HERE, file)}: <Lines${m[1]}/>`;
      if (!example || !shown || !mark) {
        problems.push(`${where} needs example, file and mark`);
        continue;
      }
      const folder = join(examples, folderIn(examples, example));
      const path =
        existsSync(folder) && statSync(folder).isDirectory()
          ? join(folder, shown)
          : join(examples, shown);
      if (!existsSync(path)) {
        problems.push(`${where}: no file ${relative(HERE, path)}`);
        continue;
      }
      const marks = read(
        readFileSync(path, 'utf8').replace(/\n$/, ''),
        shown
      ).marks;
      if (!marks.get(mark)?.length)
        problems.push(`${where}: ${shown} has no mark ${mark}`);
    }
  }
  return { count, problems };
}

/* ----------------------------------------- which app a page's code is for */

/** The `hosts` a page's front matter gives, if any. */
function hostsOf(mdx: string): PageHost[] | undefined {
  const head = /^---\n([\s\S]*?)\n---/.exec(mdx)?.[1] ?? '';
  const list = /^hosts:\s*\[([^\]]*)\]\s*$/m.exec(head)?.[1];
  if (list === undefined) return undefined;
  return list
    .split(',')
    .map(h => h.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean) as PageHost[];
}

/** Whether a path of an example's file belongs to a server or to Next.js:
 *  an App Router path, a route, or Next.js's own configuration. */
function isServerPath(path: string): boolean {
  return (
    /^(src\/)?app\//.test(path) ||
    /(^|\/)route\.tsx?$/.test(path) ||
    /^next\.config\./.test(path) ||
    /^mdx-components\./.test(path)
  );
}

/**
 * The pages that say which app their code is for (`hosts` in their front
 * matter, `lib/hosts.ts`), held to it on the built site: a page leads
 * with a React app made with Vite unless it is one of `SERVER_LEADS`, a
 * lead example holds no App Router path, route or Next.js configuration,
 * the pages of `NEXT_SECTION_PAGES` and no others show their Next.js
 * files under In Next.js, and a server-led page with a Vite app shows it
 * under In a Vite app. Pages with no `hosts` are not yet written for a
 * Vite app and are left alone.
 */
export function hostProblems(
  content: string,
  pages: Map<string, string>
): { count: number; problems: string[] } {
  const problems: string[] = [];
  let count = 0;
  const files = readdirSync(content, { recursive: true })
    .map(String)
    .filter(f => f.endsWith('.mdx'));
  for (const file of files) {
    const hosts = hostsOf(readFileSync(join(content, file), 'utf8'));
    if (!hosts) continue;
    count++;
    const address =
      `/docs/${file.replace(/\.mdx$/, '').replace(/(^|\/)index$/, '')}`.replace(
        /\/$/,
        ''
      );
    const html = pages.get(address);
    if (!html) {
      problems.push(`${file}: no built page at ${address}`);
      continue;
    }
    const serverLed = file in SERVER_LEADS;
    if (serverLed !== (hosts[0] === 'server'))
      problems.push(
        serverLed
          ? `${file}: is one of SERVER_LEADS, and its hosts do not start with server`
          : `${file}: its hosts start with server, and it is not one of SERVER_LEADS`
      );
    const withNext = NEXT_SECTION_PAGES.includes(file);
    if (withNext !== hosts.includes('next'))
      problems.push(
        withNext
          ? `${file}: is one of NEXT_SECTION_PAGES, and its hosts leave out next`
          : `${file}: its hosts name next, and it is not one of NEXT_SECTION_PAGES`
      );
    const heading = (words: string) =>
      [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].find(
        m => (m[1] ?? '').replace(/<[^>]+>/g, '').trim() === words
      )?.index;
    const nextAt = heading(NEXT_HEADING);
    if (hosts.includes('next') && nextAt === undefined)
      problems.push(`${file}: has no section headed ${NEXT_HEADING}`);
    if (
      hosts[0] === 'server' &&
      hosts.includes('react') &&
      heading(VITE_HEADING) === undefined
    )
      problems.push(`${file}: has no section headed ${VITE_HEADING}`);
    const sections = [...html.matchAll(/<section class="example[^"]*"[^>]*>/g)];
    sections.forEach((m, i) => {
      const tag = m[0];
      const name = /data-example="([^"]+)"/.exec(tag)?.[1];
      if (!name) return;
      const end = sections[i + 1]?.index ?? html.length;
      const tabs = [
        ...html.slice(m.index, end).matchAll(/data-tab="([^"]+)"/g),
      ].map(t => t[1] ?? '');
      if (/data-folder="/.test(tag)) {
        if (!/data-host="next"/.test(tag)) return;
        if (nextAt === undefined || m.index < nextAt)
          problems.push(
            `${file}: ${name}, the Next.js files, is not under ${NEXT_HEADING}`
          );
        return;
      }
      if (serverLed || !/^<section class="example"/.test(tag)) return;
      const server = tabs.filter(isServerPath);
      if (server.length)
        problems.push(
          `${file}: the example ${name} leads with ${server.join(', ')}, which belong to a server or to Next.js`
        );
      if (
        tabs.some(t => t.includes('/')) &&
        !/data-host="(vite|plain)"/.test(tag)
      )
        problems.push(
          `${file}: the folder example ${name} is not written as a Vite app (host: 'vite')`
        );
    });
  }
  return { count, problems };
}
