// Makes the reference's data once, before the site is built: the reference
// area (every public export of every entry, opened out), the index of
// names, and every name a guide shows opened out, read from the packages'
// built declarations and their source with the TypeScript compiler. The
// build's workers read the file it writes, so none of them loads a
// compiler program of its own. The file keeps a hash of everything it is
// made from, and a run that finds the same hash keeps it as it is.
//   bun scripts/reference-data.ts            (from site/, after the packages are built)
//   bun scripts/reference-data.ts --fresh    (made again whatever the hash)

import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { BUILTIN_COMMANDS } from '@drawsmith/core/edit';
import {
  readCommands,
  readFunctions,
  readInterface,
  readUnexported,
} from '../lib/reference/api.ts';
import { buildModel } from '../lib/reference/build-model.ts';
import {
  REFERENCE_DATA,
  REFERENCE_NAMES,
  type ReferenceData,
  recordKey,
} from '../lib/reference/data.ts';
import { namesIn } from '../lib/reference/names.ts';
import { computeNameIndex } from '../lib/reference/names-build.ts';
import { HOOK_ENTRIES } from '../lib/reference/sections.ts';
import { ENTRIES, type TypeDoc } from '../lib/reference/type-doc.ts';
import { describe } from '../lib/reference/types.ts';

const SITE = process.cwd();
const ROOT = join(SITE, '..');
const CONTENT = join(SITE, 'content/docs');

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

/** Every file under `dir` passing `keep`, sorted. */
function filesUnder(dir: string, keep: (path: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .flatMap(entry => {
      const path = join(dir, entry.name);
      if (entry.isDirectory())
        return entry.name === 'node_modules' ? [] : filesUnder(path, keep);
      return keep(path) ? [path] : [];
    })
    .sort();
}

/** What the data is made from: the packages' built declarations and
 *  their source (for the defaults), the help the command line prints,
 *  the registry's editor, the docs' pages and examples (for the index of
 *  names and "Used in"), COMPATIBILITY.md, and the code that makes it. */
export function referenceInputs(): string[] {
  const code = (p: string) => /\.(ts|tsx)$/.test(p) && !/\.test\.tsx?$/.test(p);
  return [
    ...readdirSync(join(ROOT, 'packages')).flatMap(pkg => [
      ...filesUnder(join(ROOT, 'packages', pkg, 'dist'), p =>
        pkg === 'cli' ? /\.(d\.ts|js)$/.test(p) : /\.d\.ts$/.test(p)
      ),
      ...filesUnder(join(ROOT, 'packages', pkg, 'src'), code),
    ]),
    ...filesUnder(join(ROOT, 'registry/src'), code),
    join(ROOT, 'registry/registry.json'),
    join(ROOT, 'registry/README.md'),
    join(ROOT, 'COMPATIBILITY.md'),
    join(ROOT, 'tsconfig.base.json'),
    join(ROOT, 'scripts/size-budgets.json'),
    ...filesUnder(CONTENT, p => /\.(mdx|json)$/.test(p)),
    ...filesUnder(join(SITE, 'examples'), () => true),
    join(SITE, 'gallery/entries.ts'),
    join(SITE, 'lib/packages.ts'),
    ...filesUnder(join(SITE, 'lib/reference'), code),
    join(SITE, 'scripts/reference-data.ts'),
  ];
}

/** The hash of everything the data is made from: each file's path and
 *  bytes. */
export function referenceHash(): string {
  const hash = createHash('sha256');
  for (const file of referenceInputs()) {
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    hash.update(relative(ROOT, file));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** The reference data, made from the pages, the declarations and the
 *  source. */
export async function makeReferenceData(
  hash = referenceHash()
): Promise<ReferenceData> {
  const model = await buildModel();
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
  return {
    ...computeNameIndex(model),
    docs: sorted,
    internal,
    records,
    model,
    hash,
  };
}

/** The hash the data file was made with, or none. */
export function madeWith(): string | undefined {
  if (!existsSync(REFERENCE_DATA) || !existsSync(REFERENCE_NAMES))
    return undefined;
  // The hash is the file's last key, so it is read without parsing the
  // whole file.
  const text = readFileSync(REFERENCE_DATA, 'utf8');
  return /"hash":"([0-9a-f]{64})"\}\s*$/.exec(text)?.[1];
}

if (import.meta.main) {
  const started = performance.now();
  const hash = referenceHash();
  if (!process.argv.includes('--fresh') && madeWith() === hash) {
    console.log(
      `reference data: unchanged, kept (${Math.round(performance.now() - started)} ms)`
    );
  } else {
    const data = await makeReferenceData(hash);
    mkdirSync(dirname(REFERENCE_DATA), { recursive: true });
    // The index of names on its own, for the MDX plugins, written first:
    // the data's hash, written last, says both are made.
    const { names, fields } = data;
    writeFileSync(REFERENCE_NAMES, `${JSON.stringify({ names, fields })}\n`);
    writeFileSync(REFERENCE_DATA, `${JSON.stringify(data)}\n`);
    const items = data.model.packages.flatMap(p =>
      p.pages.flatMap(page => page.groups.flatMap(g => g.items))
    );
    console.log(
      `reference data: ${Object.keys(data.names).length} names, ${items.length} reference entries, ${Object.keys(data.docs).length} opened out for guides (${Math.round(performance.now() - started)} ms)`
    );
  }
}
