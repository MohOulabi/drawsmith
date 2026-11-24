// Makes the reference's data once, before the site is built: the index of
// names from the reference pages, and every name the pages show opened out,
// read from the packages' built declarations with the TypeScript compiler.
// The build's workers read the file it writes, so none of them loads a
// compiler program of its own.
//   bun scripts/reference-data.ts            (from site/, after the packages are built)

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BUILTIN_COMMANDS } from '@drawsmith/core/edit';
import {
  readCommands,
  readFunctions,
  readInterface,
  readUnexported,
} from '../lib/reference/api.ts';
import {
  REFERENCE_DATA,
  type ReferenceData,
  recordKey,
} from '../lib/reference/data.ts';
import { namesIn } from '../lib/reference/names.ts';
import { computeNameIndex } from '../lib/reference/names-build.ts';
import { HOOK_ENTRIES } from '../lib/reference/sections.ts';
import { ENTRIES, type TypeDoc } from '../lib/reference/type-doc.ts';
import { describe } from '../lib/reference/types.ts';

const CONTENT = join(process.cwd(), 'content/docs');

/** Every MDX file of the docs. */
function mdxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return mdxFiles(path);
    return entry.name.endsWith('.mdx') ? [path] : [];
  });
}

/** The value of one attribute of a tag written in MDX. */
function attribute(tag: string, name: string): string | undefined {
  return new RegExp(`\\b${name}=['"]([^'"]+)['"]`).exec(tag)?.[1];
}

/** The reference data, made from the pages and the declarations. */
export function makeReferenceData(): ReferenceData {
  const docs: Record<string, TypeDoc> = {};
  const internal: Record<string, string[]> = {};
  const add = (name: string, entry?: string) => {
    const doc = describe(name, entry);
    docs[`${entry ?? ''}:${name}`] = doc;
    docs[`${doc.entry}:${name}`] = doc;
  };
  for (const file of mdxFiles(CONTENT)) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/<ApiEntries\b[\s\S]*?\/>/g))
      for (const name of namesIn(m[0])) add(name, attribute(m[0], 'entry'));
    for (const m of text.matchAll(/<Signature\b[^>]*\/>/g))
      add(attribute(m[0], 'of') ?? '', attribute(m[0], 'entry'));
    for (const m of text.matchAll(/<ApiInternal\b[^>]*\/>/g)) {
      const entry = attribute(m[0], 'entry') ?? '';
      const path = ENTRIES[entry];
      if (!path) throw new Error(`no entry is named ${entry}`);
      internal[entry] = readUnexported(path, () => true).filter(n =>
        /^[a-z]/.test(n)
      );
    }
  }
  // What the other reference pages read: the commands, the hooks of each
  // entry, and the fields of every type a page lists with PropsReference
  // (and the theme's colours, which the variables page reads).
  const records: Record<string, unknown> = {};
  const isHook = (n: string) => /^use[A-Z]/.test(n);
  records[recordKey('commands')] = readCommands(
    Object.keys(BUILTIN_COMMANDS).sort()
  );
  for (const { types } of HOOK_ENTRIES) {
    records[recordKey('hooks', types)] = readFunctions(types, isHook);
    records[recordKey('inside', types)] = readUnexported(types, isHook);
  }
  const svg = 'packages/core/dist/svg/index.d.ts';
  records[recordKey('interface', svg, 'ThemeColors')] = readInterface(
    svg,
    'ThemeColors'
  );
  for (const file of mdxFiles(CONTENT))
    for (const m of readFileSync(file, 'utf8').matchAll(
      /<PropsReference\b[^>]*>/g
    )) {
      const types = attribute(m[0], 'types') ?? '';
      const name = attribute(m[0], 'name') ?? '';
      records[recordKey('interface', types, name)] = readInterface(types, name);
    }
  const sorted = Object.fromEntries(
    Object.entries(docs).sort(([a], [b]) => a.localeCompare(b))
  );
  return { ...computeNameIndex(), docs: sorted, internal, records };
}

if (import.meta.main) {
  const data = makeReferenceData();
  mkdirSync(dirname(REFERENCE_DATA), { recursive: true });
  writeFileSync(REFERENCE_DATA, `${JSON.stringify(data)}\n`);
  console.log(
    `reference data: ${Object.keys(data.names).length} names, ${Object.keys(data.docs).length} opened out`
  );
}
