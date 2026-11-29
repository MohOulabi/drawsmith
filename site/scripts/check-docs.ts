// The site check's assertions about the docs pages themselves: that they
// speak to a reader who installed the packages, and that every reference
// page made from the code lists all of what the code has.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BUILTIN_SHAPES, COERCE_CODES } from '@drawsmith/core';
import { DRAWIO_WARNING_CODES } from '@drawsmith/core/drawio';
import { DRAWIO_WRITE_WARNING_CODES } from '@drawsmith/core/drawio/write';
import { BUILTIN_COMMANDS, OP_CODES } from '@drawsmith/core/edit';
import { LAYOUT_CODES } from '@drawsmith/core/layout';
import { IMPORT_WARNING_CODES } from '@drawsmith/core/mermaid';
import { WRITE_WARNING_CODES } from '@drawsmith/core/mermaid/write';
import { PLANTUML_WARNING_CODES } from '@drawsmith/core/plantuml';
import { ISSUE_CODES } from '@drawsmith/core/validate';
import * as viewer from '@drawsmith/react';
import * as editing from '@drawsmith/react/edit';
import { CODE_LISTS, readCodes } from '../lib/reference/codes.ts';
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
  const format = byId('/docs/packages/core/format', [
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
      '/docs/packages/core/commands',
      Object.keys(BUILTIN_COMMANDS).map(name => refId('command', name))
    )
  );

  for (const [path, entry] of [
    ['/docs/packages/react/hooks', viewer],
    ['/docs/packages/react-edit/hooks', editing],
  ] as const)
    out.push(
      byId(
        path,
        Object.keys(entry)
          .filter(name => /^use[A-Z]/.test(name))
          .map(name => refId('hook', name))
      )
    );

  out.push(
    byId(
      '/docs/packages/core/shapes',
      BUILTIN_SHAPES.map(name => refId('shape', name))
    )
  );

  // Keys: every binding once, by its keys and its name.
  const listed = dataIn(page('/docs/packages/react-edit/keys'), 'binding');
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
    page: '/docs/packages/react-edit/keys',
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
    dataIn(page('/docs/packages/core/theme-variables'), 'variable')
  );
  out.push({
    page: '/docs/packages/core/theme-variables',
    expected: variables.length,
    missing: variables.filter(v => !onPage.has(v)),
  });

  // Warnings: every code of every list, from the arrays the packages
  // export, and the parser's from where it is declared.
  const exported: Record<string, readonly string[]> = {
    'mermaid-import': IMPORT_WARNING_CODES,
    'mermaid-write': WRITE_WARNING_CODES,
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
  const shownCodes = new Set(
    dataIn(page('/docs/packages/core/warnings'), 'code')
  );
  out.push({
    page: '/docs/packages/core/warnings',
    expected: codes.length,
    missing: codes.filter(c => !shownCodes.has(c)),
  });
  return out;
}

/* ------------------------------------------------- the docs' structure */

/** The parts every use case page has, in this order, by heading. */
export const USE_CASE_PARTS: readonly string[] = [
  'What you get',
  'Packages you need',
  'Steps',
  'Make it yours',
  'Reference used',
  'Examples',
];

/** The package each folder under `packages/` documents. The ready-made
 *  editor is copied, not installed, so its pages name no package. */
export const PACKAGE_FOLDERS: Record<string, string | null> = {
  core: '@drawsmith/core',
  react: '@drawsmith/react',
  'react-edit': '@drawsmith/react/edit',
  editor: null,
  dom: '@drawsmith/dom',
  workflow: '@drawsmith/workflow',
  export: '@drawsmith/export',
  markdown: '@drawsmith/markdown',
  cli: '@drawsmith/cli',
  icons: '@drawsmith/icons',
};

/**
 * What is out of place in the docs' structure: a use case page without
 * its six parts in order, a package section without its Overview, Guides,
 * Reference and Examples, a package's page that names another package,
 * and a previous or next link that leaves the package it is in.
 */
export function structureProblems(
  content: string,
  pages: Map<string, string>
): string[] {
  const found: string[] = [];
  const cases = join(content, 'use-cases');
  const casePages = [
    ...readdirSync(cases)
      .filter(f => f.endsWith('.mdx') && f !== 'index.mdx')
      .map(f => join(cases, f)),
    join(cases, 'workflows/index.mdx'),
  ];
  for (const file of casePages) {
    const headings = [
      ...readFileSync(file, 'utf8').matchAll(/^## (.+)$/gm),
    ].map(m => m[1]);
    if (headings.join('|') !== USE_CASE_PARTS.join('|'))
      found.push(
        `${relative(HERE, file)}: its parts are ${headings.join(', ')}`
      );
  }
  for (const [folder, name] of Object.entries(PACKAGE_FOLDERS)) {
    const dir = join(content, 'packages', folder);
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')) as {
      pages: string[];
    };
    const list = meta.pages;
    if (list[0] !== 'index') found.push(`${folder}: no Overview first`);
    for (const part of ['Guides', 'Reference', 'Examples']) {
      const at = list.indexOf(`---${part}---`);
      const next = list[at + 1];
      if (at < 0 || !next || next.startsWith('---'))
        found.push(`${folder}: no pages under ${part}`);
    }
    for (const file of filesIn(dir, '.mdx')) {
      const front = /^---\n([\s\S]*?)\n---/.exec(readFileSync(file, 'utf8'));
      const named = /^packages:\s*\[(.*)\]$/m.exec(front?.[1] ?? '')?.[1];
      const listed = (named ?? '')
        .split(',')
        .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
      const wrong = listed.filter(p => p !== name);
      if (wrong.length)
        found.push(`${relative(HERE, file)} names ${wrong.join(', ')}`);
    }
    const prefix = `/docs/packages/${folder}`;
    for (const [path, html] of pages) {
      if (path !== prefix && !path.startsWith(`${prefix}/`)) continue;
      const pager = /<nav class="pager"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';
      for (const m of pager.matchAll(/href="([^"]+)"/g)) {
        const to = m[1] ?? '';
        if (to !== prefix && !to.startsWith(`${prefix}/`))
          found.push(`${path}: previous or next leaves for ${to}`);
      }
    }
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
