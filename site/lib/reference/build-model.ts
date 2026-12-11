import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { GALLERY } from '../../gallery/entries';
import { readPackages } from '../packages';
import { docOf, exportsOf, load, loadAll } from './api';
import {
  EDITOR_FOLDER,
  EDITOR_MAIN_FILES,
  EDITOR_PART_PAGES,
  REFERENCE,
  type RefEntryPoint,
  type RefGroup,
  type RefPackage,
  type RefPage,
  refAddress,
} from './catalog';
import { readCliHelp } from './cli-help';
import { CODE_LISTS, readCodes } from './codes';
import { readDefaults, sourceOfEntry } from './defaults';
import { refId } from './ids';
import type {
  ClosedList,
  DefaultSource,
  ReferenceModel,
  RefGroupModel,
  RefItem,
  RefPackageModel,
  RefPageModel,
  UsedIn,
} from './model';
import { itemId } from './model';
import type { Member, TypeDoc } from './type-doc';
import { addEntry, describe } from './types';

/*
 * Making the reference area from the built declarations, with the
 * TypeScript compiler: every public export of every entry point of every
 * package, placed on its page by the catalog's rules, opened out, with
 * the defaults its source states, what it throws, the closed list it is
 * and the guides and examples that use it. Run once before the build by
 * `scripts/reference-data.ts`, never inside it.
 */

/** The repository's root and the docs' folder, from the site's folder. */
const ROOT = join(process.cwd(), '..');
const CONTENT = join(process.cwd(), 'content/docs');

/* ------------------------------------------- the ready-made editor */

/** The registry's items, for the words each file of the editor is
 *  given. */
interface RegistryItem {
  name: string;
  title?: string;
  description?: string;
  files?: { path: string }[];
}

function registryItems(): RegistryItem[] {
  return (
    JSON.parse(readFileSync(join(ROOT, 'registry/registry.json'), 'utf8')) as {
      items: RegistryItem[];
    }
  ).items;
}

/** The ready-made editor as a package: each code file of its folder an
 *  entry, its first page the editor and its shell, the second every
 *  other file grouped by the registry item that brings it. */
function editorPackage(base: RefPackage): RefPackage {
  const files = readdirSync(join(ROOT, EDITOR_FOLDER))
    .filter(f => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    .sort();
  const items = registryItems();
  const itemOf = (file: string) =>
    items.find(i =>
      (i.files ?? []).some(f => f.path === `src/components/editor/${file}`)
    );
  const entryOf = (file: string) =>
    `@/components/lineweight/editor/${file.replace(/\.tsx?$/, '')}`;
  const entries: RefEntryPoint[] = files.map(file => ({
    name: entryOf(file),
    types: `${EDITOR_FOLDER}/${file}`,
  }));
  const main = files.filter(f =>
    EDITOR_MAIN_FILES.includes(f.replace(/\.tsx?$/, ''))
  );
  const rest = files.filter(f => !main.includes(f));
  const titled = (file: string, title?: string): RefGroup => ({
    title: title ?? file.replace(/\.tsx?$/, ''),
    entry: entryOf(file),
    rest: true,
  });
  const pages: RefPage[] = base.pages.map(page => {
    if (page.slug === 'editor')
      return {
        ...page,
        groups: main
          .slice()
          .reverse()
          .map(f => titled(f, itemOf(f)?.title)),
      };
    const items = EDITOR_PART_PAGES[page.slug];
    if (items) {
      const lists = Object.values(EDITOR_PART_PAGES);
      const mine = rest.filter(f => {
        if (lists.some(l => l.includes(f))) return items.includes(f);
        const item = itemOf(f)?.name ?? '';
        const listed = lists.some(l => l.includes(item));
        return items.includes(item) || (!listed && page.slug === 'shared');
      });
      return {
        ...page,
        groups: mine.map(f => {
          const item = itemOf(f);
          return titled(
            f,
            item
              ? `${item.title ?? item.name}: ${f.replace(/\.tsx?$/, '')}`
              : undefined
          );
        }),
      };
    }
    return page;
  });
  return { ...base, entries, pages };
}

/** What a package is for, in the docs' own line for it, or for an
 *  entry the docs treat as a package (`@drawsmith/react/edit`) what the
 *  entry holds. */
function packageWords(name: string): string {
  const all = readPackages();
  const own = all.find(p => p.name === name);
  if (own) return own.description;
  const entry = all.flatMap(p => p.entries).find(e => e.name === name);
  return entry?.holds ? `${entry.holds}.` : '';
}

/** What one file of the editor holds: the first sentence of the
 *  registry item that brings it. */
function editorWords(entry: string): string {
  const file = /^@\/components\/editor\/(.+)$/.exec(entry)?.[1];
  if (!file) return '';
  const item = registryItems().find(i =>
    (i.files ?? []).some(f =>
      new RegExp(`^src/components/editor/${file}\\.tsx?$`).test(f.path)
    )
  );
  return oneSentence(item?.description ?? '');
}

/** The catalog, with the editor's files filled in. */
export function referencePackages(): RefPackage[] {
  return REFERENCE.map(p => (p.id === 'editor' ? editorPackage(p) : p));
}

/* ------------------------------------------- COMPATIBILITY.md's lists */

/** The rows of COMPATIBILITY.md's tables of closed lists: each name the
 *  first cell names, with whether it may grow and what to do with a value
 *  you do not know. */
function compatibilityRows(): Map<string, { growth: string; unknown: string }> {
  const text = readFileSync(join(ROOT, 'COMPATIBILITY.md'), 'utf8');
  const out = new Map<string, { growth: string; unknown: string }>();
  for (const line of text.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const cells = line
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map(c => c.trim());
    const [names = '', , growth = '', unknown = ''] = cells;
    if (!/^(May grow|Fixed)$/.test(growth)) continue;
    for (const m of names.matchAll(/`([^`]+)`/g))
      out.set(m[1] ?? '', { growth, unknown });
  }
  return out;
}

/* ------------------------------------------------------ opening out */

/** A member opened one level and no further: deeper types are links to
 *  their own entries. */
function oneLevel(m: Member): Member {
  const out: Member = { ...m };
  if (out.open)
    out.open = out.open.map(f => {
      const { open: _open, call, ...rest } = f;
      return call
        ? { ...rest, call: { ...call, params: call.params.map(flat) } }
        : rest;
    });
  if (out.call) out.call = { ...out.call, params: out.call.params.map(flat) };
  return out;
}

function flat(m: Member): Member {
  const { open: _open, call: _call, ...rest } = m;
  return rest;
}

/** The doc with its parameters and fields opened one level. */
function trimmed(doc: TypeDoc): TypeDoc {
  return {
    ...doc,
    params: doc.params.map(oneLevel),
    fields: doc.fields.map(oneLevel),
    ...(doc.returns ? { returns: oneLevel(doc.returns) } : {}),
  };
}

/** What a doc comment says a function throws, or that it never does:
 *  `@throws` tags, and its sentences that say so. */
function throwsOf(symbol: ts.Symbol, about: string): string[] {
  const tags = symbol
    .getJsDocTags()
    .filter(t => t.name === 'throws')
    .map(t => ts.displayPartsToString(t.text).trim())
    .filter(Boolean);
  // The comment's prose, without the code it shows, a list item or a
  // paragraph a sentence of its own.
  const prose = about
    .split('\n')
    .filter(line => !/^ {2}/.test(line))
    .join('\n')
    .split(/\n\s*\n|\n\s*-\s+|^\s*-\s+/m)
    .map(block => block.replace(/\s+/g, ' ').trim());
  const said = prose
    .flatMap(block => block.split(/(?<=[.!?])\s+(?=[A-Z`])/))
    .filter(s => /\bthrows?\b|\brejects?\b|\bthrown\b/i.test(s));
  return [...tags, ...said];
}

/** The first sentence of a comment, up to its first full stop: a colon
 *  inside it, before a list or an example, does not end it. */
function oneSentence(about: string): string {
  const flat = about
    .split('\n')
    .filter(line => !/^ {2}/.test(line))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const end = /[.!?](?=\s+[A-Z`(]|$)/.exec(flat);
  return end ? flat.slice(0, end.index + 1) : flat;
}

/** Whether a comment reads as the one sentence a reader needs: it is
 *  there, it says something in words, and it ends as a sentence. */
function describes(sentence: string): boolean {
  const words = sentence
    .replace(/`[^`]*`/g, 'x')
    .split(/\s+/)
    .filter(Boolean);
  return words.length >= 3 && /[.:)]$/.test(sentence.trim());
}

/* ---------------------------------------------------- the model */

/** One name of one entry, before it is placed. */
interface Found {
  name: string;
  entry: string;
  pkg: string;
  symbol: ts.Symbol;
  /** The entry that declares it, when another package does. */
  home?: string;
}

/** The entry whose declaration file is `file`, of any package. */
function entryOfFile(
  packages: RefPackage[],
  file: string
): { pkg: string; entry: string } | undefined {
  const path = relative(ROOT, file);
  for (const p of packages)
    for (const e of p.entries)
      if (e.types === path) return { pkg: p.id, entry: e.name };
  return undefined;
}

/** A declaration's text, so two declarations of one name in one package
 *  are known to be the same thing. */
function declaredAs(symbol: ts.Symbol): string {
  return (symbol.declarations ?? [])
    .map(d => d.getText())
    .join('\n')
    .replace(/\b([A-Z][A-Za-z]*[a-z])\d+\b/g, '$1')
    .replace(/\s+/g, ' ');
}

/** The group of `page` a name of `entry` goes in, by the catalog's rules,
 *  across every page of the package in order. */
function groupFor(
  pkg: RefPackage,
  entry: string,
  name: string
): { page: RefPage; group: RefGroup } | undefined {
  for (const page of pkg.pages)
    for (const group of page.groups) {
      if (group.entry !== entry) continue;
      if (group.names?.includes(name) || group.match?.test(name))
        return { page, group };
    }
  for (const page of pkg.pages)
    for (const group of page.groups)
      if (group.entry === entry && group.rest) return { page, group };
  return undefined;
}

/** The kind of an entry, from what the compiler says it is. */
function kindOf(doc: TypeDoc, symbol: ts.Symbol): RefItem['kind'] {
  if (symbol.flags & ts.SymbolFlags.Class) return 'class';
  if (doc.kind === 'interface' || doc.kind === 'type') return 'type';
  if (doc.kind === 'value') return 'constant';
  return doc.kind;
}

/** The values of a constant that is a tuple of literals. */
function tupleValues(symbol: ts.Symbol, path: string): string[] | undefined {
  const { checker, file } = load(path);
  const type = checker.getTypeOfSymbolAtLocation(symbol, file);
  if (!checker.isTupleType(type)) return undefined;
  const values: string[] = [];
  for (const arg of checker.getTypeArguments(type as ts.TypeReference)) {
    if (arg.isStringLiteral()) values.push(`'${arg.value}'`);
    else if (arg.isNumberLiteral()) values.push(String(arg.value));
    else return undefined;
  }
  return values.length >= 2 ? values : undefined;
}

/** Puts the defaults the source states on the parameters and their
 *  fields, and keeps where each came from. */
function withDefaults(
  doc: TypeDoc,
  found: Record<string, DefaultSource> | undefined
): Record<string, DefaultSource> {
  const out: Record<string, DefaultSource> = {};
  if (!found) return out;
  doc.params.forEach((param, i) => {
    const own = found[`#${i}`];
    if (own && !param.default) {
      param.default = own.value;
      out[param.name] = own;
    }
    for (const field of param.open ?? []) {
      const source = found[`#${i}.${field.name}`];
      if (source && !field.default) {
        field.default = source.value;
        out[`${param.name}.${field.name}`] = source;
      }
    }
  });
  return out;
}

/** Makes the whole reference model. */
export async function buildModel(): Promise<ReferenceModel> {
  const packages = referencePackages();
  const typesOf = (entry: string): string =>
    packages.flatMap(p => p.entries).find(e => e.name === entry)?.types ?? '';
  for (const p of packages)
    for (const e of p.entries) if (e.types) addEntry(e.name, e.types);
  loadAll(
    packages.flatMap(p => p.entries.flatMap(e => (e.types ? [e.types] : [])))
  );
  const rows = compatibilityRows();
  const codeLists = new Map(CODE_LISTS.map(l => [l.name, l]));
  // Every name of every entry, with the package that declares it.
  const found: Found[] = [];
  let exportCount = 0;
  for (const pkg of packages)
    for (const entry of pkg.entries) {
      if (!entry.types) continue;
      for (const [name, symbol] of exportsOf(entry.types)) {
        exportCount++;
        const file = symbol.declarations?.[0]?.getSourceFile().fileName ?? '';
        const declaring = entryOfFile(packages, file);
        found.push({
          name,
          entry: entry.name,
          pkg: pkg.id,
          symbol,
          ...(declaring && declaring.pkg !== pkg.id
            ? { home: declaring.entry }
            : {}),
        });
      }
    }
  // A name one package exports from several entries, declared the same
  // way, is one entry at the first; the others are listed with it.
  const first = new Map<string, Found>();
  const also = new Map<Found, string[]>();
  const items = new Map<Found, true>();
  for (const f of found) {
    if (f.home) continue;
    const key = `${f.pkg}:${f.name}:${declaredAs(f.symbol)}`;
    const known = first.get(key);
    if (known) also.set(known, [...(also.get(known) ?? []), f.entry]);
    else {
      first.set(key, f);
      items.set(f, true);
    }
  }
  // Every package's source files, read as one program for the defaults.
  const roots = packages
    .flatMap(p =>
      p.entries.map(e => (e.types ? sourceOfEntry(e.name) : undefined))
    )
    .filter((r): r is string => Boolean(r));
  const defaultsByEntry = new Map<
    string,
    Map<string, Record<string, DefaultSource>>
  >();
  for (const pkg of packages)
    for (const entry of pkg.entries) {
      if (!entry.types) continue;
      const names = found
        .filter(f => f.entry === entry.name && items.has(f))
        .map(f => f.name);
      defaultsByEntry.set(entry.name, readDefaults(roots, entry.name, names));
    }

  const unplaced: { entry: string; name: string }[] = [];
  const undescribed: ReferenceModel['undescribed'] = [];
  const models: RefPackageModel[] = [];
  const homes = new Map<string, string>();
  // The pages, with their items, placed by the catalog.
  for (const pkg of packages) {
    const pages: RefPageModel[] = pkg.pages.map(page => ({
      slug: page.slug,
      title: page.title,
      about: page.about,
      address: refAddress(pkg.id, page.slug),
      groups: page.groups.map(g => ({
        title: g.title,
        id: refId('group', g.title),
        items: [],
      })),
      ...(page.extra ? { extra: page.extra } : {}),
      ...(page.splitFrom ? { splitFrom: page.splitFrom } : {}),
    }));
    const groupModel = (page: RefPage, group: RefGroup): RefGroupModel => {
      const p = pages[pkg.pages.indexOf(page)];
      const g = p?.groups[page.groups.indexOf(group)];
      if (!g) throw new Error(`no group ${group.title}`);
      return g;
    };
    const passed = new Map<string, Found[]>();
    for (const f of found) {
      if (f.pkg !== pkg.id) continue;
      if (f.home) {
        passed.set(f.entry, [...(passed.get(f.entry) ?? []), f]);
        continue;
      }
      if (!items.has(f)) continue;
      const placed = groupFor(pkg, f.entry, f.name);
      if (!placed) {
        unplaced.push({ entry: f.entry, name: f.name });
        continue;
      }
      const entryPoint = pkg.entries.find(e => e.name === f.entry);
      const path = entryPoint?.types ?? '';
      const { checker } = load(path);
      const doc = trimmed(describe(f.name, f.entry));
      const about = docOf(f.symbol, checker);
      const kind = kindOf(doc, f.symbol);
      const defaults = withDefaults(
        doc,
        defaultsByEntry.get(f.entry)?.get(f.name)
      );
      const sentence = oneSentence(about);
      const item: RefItem = {
        name: f.name,
        entry: f.entry,
        alsoFrom: also.get(f) ?? [],
        kind,
        sentence,
        doc,
        throws:
          kind === 'function' || kind === 'hook' || kind === 'component'
            ? throwsOf(f.symbol, about)
            : [],
        defaults,
        usedIn: [],
      };
      const list = closedList(f, doc, path, rows, codeLists);
      if (list) item.list = list;
      const g = groupModel(placed.page, placed.group);
      if (g.items.some(i => i.name === f.name))
        throw new Error(
          `${f.name} is on ${placed.page.slug} twice: two declarations of one name meet on a page`
        );
      g.items.push(item);
      const address = refAddress(pkg.id, placed.page.slug);
      if (!homes.has(`${f.entry}:${f.name}`))
        homes.set(`${f.entry}:${f.name}`, `${address}#${itemId(f.name)}`);
      for (const other of item.alsoFrom)
        homes.set(`${other}:${f.name}`, `${address}#${itemId(f.name)}`);
      if (!describes(sentence))
        undescribed.push({
          pkg: pkg.id,
          page: placed.page.slug,
          name: f.name,
          entry: f.entry,
        });
    }
    // Names this package passes on from another, on the page of the
    // entry's last group, each pointing at its home.
    for (const [entry, list] of passed) {
      const page =
        [...pkg.pages]
          .reverse()
          .find(p => p.groups.some(g => g.entry === entry && g.rest)) ??
        [...pkg.pages]
          .reverse()
          .find(p => p.groups.some(g => g.entry === entry));
      const p = page && pages[pkg.pages.indexOf(page)];
      if (!p) {
        for (const f of list) unplaced.push({ entry, name: f.name });
        continue;
      }
      const byHome = new Map<string, Found[]>();
      for (const f of list)
        byHome.set(f.home ?? '', [...(byHome.get(f.home ?? '') ?? []), f]);
      for (const [home, names] of byHome)
        p.groups.push({
          title: `Passed on from ${home}`,
          id: refId('group', 'passed on from', home),
          items: names.map(f => ({
            name: f.name,
            entry: f.entry,
            alsoFrom: [],
            passedOn: { href: '', entry: home },
            kind: 'type',
            sentence: oneSentence(docOf(f.symbol, load(typesOf(home)).checker)),
            throws: [],
            defaults: {},
            usedIn: [],
          })),
        });
    }
    models.push({
      id: pkg.id,
      name: pkg.name,
      about: pkg.about ?? packageWords(pkg.name),
      install: pkg.install,
      address: refAddress(pkg.id),
      entries: pkg.entries.map(e => ({
        name: e.name,
        loads: editorWords(e.name),
        count: found.filter(f => f.entry === e.name).length,
        pages: [],
      })),
      pages,
      usedIn: [],
    });
  }
  // Passed-on names point at their homes, and take their kind.
  const byHome = new Map<string, RefItem>();
  for (const pkg of models)
    for (const page of pkg.pages)
      for (const group of page.groups)
        for (const item of group.items)
          if (!item.passedOn) byHome.set(`${item.entry}:${item.name}`, item);
  for (const pkg of models)
    for (const page of pkg.pages)
      for (const group of page.groups)
        for (const item of group.items) {
          if (!item.passedOn) continue;
          const home = byHome.get(`${item.passedOn.entry}:${item.name}`);
          item.passedOn.href =
            homes.get(`${item.passedOn.entry}:${item.name}`) ?? '';
          if (home) {
            item.kind = home.kind;
            home.alsoFrom = [...new Set([...home.alsoFrom, item.entry])];
          }
          if (!item.passedOn.href)
            unplaced.push({ entry: item.entry, name: item.name });
        }
  // Each entry point lists the pages its names are on.
  for (const pkg of models)
    for (const entry of pkg.entries)
      entry.pages = pkg.pages
        .filter(p =>
          p.groups.some(g => g.items.some(i => i.entry === entry.name))
        )
        .map(p => p.address);
  usedInAll(models);
  return {
    packages: models,
    cli: await readCliHelp(),
    undescribed,
    unplaced,
    exports: exportCount,
  };
}

/** The closed list an entry is, when it is one: a constant tuple of
 *  literals, or a type that is a union of literals. */
function closedList(
  f: Found,
  doc: TypeDoc,
  path: string,
  rows: Map<string, { growth: string; unknown: string }>,
  codeLists: Map<string, (typeof CODE_LISTS)[number]>
): ClosedList | undefined {
  let values: { value: string; about: string }[] | undefined;
  const codes = codeLists.get(f.name);
  if (codes)
    values = readCodes(codes).map(c => ({
      value: `'${c.code}'`,
      about: c.about,
    }));
  else {
    const tuple = tupleValues(f.symbol, path);
    if (tuple) values = tuple.map(value => ({ value, about: '' }));
    else if (
      doc.union.length >= 2 &&
      doc.union.every(m => /^['"\d-]/.test(m.value))
    )
      values = doc.union.map(m => ({ value: m.value, about: m.about }));
  }
  if (!values) return undefined;
  const row = rows.get(f.name);
  return {
    values,
    ...(row ? { growth: row.growth, unknown: row.unknown } : {}),
  };
}

/* ------------------------------------------------------- used in */

/** Every MDX page but those the reference draws from the code, with its
 *  address and title. */
function guidePages(): {
  page: string;
  title: string;
  text: string;
}[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return walk(path);
      return entry.name.endsWith('.mdx') ? [path] : [];
    });
  return walk(CONTENT)
    .map(file => {
      const text = readFileSync(file, 'utf8');
      return {
        page: `/docs/${relative(CONTENT, file)}`
          .replace(/\.mdx$/, '')
          .replace(/\/index$/, ''),
        title: /^title:\s*['"]?(.+?)['"]?\s*$/m.exec(text)?.[1] ?? file,
        text,
      };
    })
    .filter(p => !/<Reference(Page|Hub|Home)\b/.test(p.text));
}

/** The names a file of code imports from the packages. */
function importsOf(code: string): { name: string; from: string }[] {
  const out: { name: string; from: string }[] = [];
  for (const m of code.matchAll(
    /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"](@drawsmith\/[^'"]+|@\/components\/[^'"]+)['"]/g
  ))
    for (const part of (m[1] ?? '').split(','))
      out.push({
        name:
          part
            .trim()
            .replace(/^type\s+/, '')
            .split(/\s+as\s+/)[0] ?? '',
        from: m[2] ?? '',
      });
  return out.filter(i => i.name);
}

/** The examples by name, with the files each shows. */
function exampleFiles(): Map<string, string[]> {
  const text = readFileSync(join(process.cwd(), 'examples/index.ts'), 'utf8');
  const out = new Map<string, string[]>();
  for (const m of text.matchAll(
    /^ {2}'?([a-z0-9-]+)'?: \{[\s\S]*?files: \[([^\]]*)\]/gm
  ))
    out.set(
      m[1] ?? '',
      [...(m[2] ?? '').matchAll(/'([^']+)'/g)].map(f => f[1] ?? '')
    );
  return out;
}

/** The gallery's examples, by the docs example each runs: the entries
 *  read as data, so their order in the file does not matter, and a whole
 *  app, which runs no docs example, left out. */
function galleryPages(): { name: string; title: string; example: string }[] {
  return GALLERY.flatMap(entry =>
    entry.example
      ? [{ name: entry.name, title: entry.title, example: entry.example }]
      : []
  );
}

/** Fills each entry's "Used in": the guides whose prose or code names it
 *  or links to it, the guides whose examples import it, and the gallery
 *  pages that run those examples. A name is known by the entry it is
 *  imported from when there is an import, and by the first package that
 *  has it when it is named alone. */
function usedInAll(models: RefPackageModel[]): void {
  const byName = new Map<string, RefItem>();
  const byEntry = new Map<string, RefItem>();
  for (const pkg of models)
    for (const page of pkg.pages)
      for (const group of page.groups)
        for (const item of group.items) {
          if (item.passedOn) continue;
          if (!byName.has(item.name)) byName.set(item.name, item);
          byEntry.set(`${item.entry}:${item.name}`, item);
          for (const other of item.alsoFrom)
            byEntry.set(`${other}:${item.name}`, item);
        }
  const add = (item: RefItem | undefined, use: UsedIn) => {
    if (item && !item.usedIn.some(u => u.href === use.href))
      item.usedIn.push(use);
  };
  const files = exampleFiles();
  const importedBy = new Map<string, Set<RefItem>>();
  for (const [name, list] of files) {
    const found = new Set<RefItem>();
    for (const file of list) {
      let code = '';
      try {
        code = readFileSync(join(process.cwd(), 'examples', file), 'utf8');
      } catch {
        continue;
      }
      for (const i of importsOf(code)) {
        const item = byEntry.get(`${i.from}:${i.name}`);
        if (item) found.add(item);
      }
    }
    importedBy.set(name, found);
  }
  for (const page of guidePages()) {
    const use = { title: page.title, href: page.page };
    for (const m of page.text.matchAll(/`<?([A-Za-z_$][\w$]*)/g))
      add(byName.get(m[1] ?? ''), use);
    for (const i of importsOf(page.text))
      add(byEntry.get(`${i.from}:${i.name}`), use);
    for (const m of page.text.matchAll(/<Example\s+name=['"]([^'"]+)['"]/g))
      for (const item of importedBy.get(m[1] ?? '') ?? []) add(item, use);
    for (const m of page.text.matchAll(
      /\/docs\/reference\/[a-z-]+\/[a-z-]+#([\w$.]+)/g
    ))
      add(byName.get((m[1] ?? '').split('.')[0] ?? ''), use);
  }
  for (const g of galleryPages())
    for (const item of importedBy.get(g.example) ?? [])
      add(item, { title: g.title, href: `/examples/${g.name}` });
  // A package's hub lists the guides that use any of its names.
  for (const pkg of models) {
    const seen = new Map<string, UsedIn>();
    for (const page of pkg.pages)
      for (const group of page.groups)
        for (const item of group.items)
          for (const use of item.usedIn)
            if (use.href.startsWith('/docs/')) seen.set(use.href, use);
    pkg.usedIn = [...seen.values()].sort((a, b) =>
      a.title.localeCompare(b.title)
    );
  }
  for (const item of byEntry.values())
    item.usedIn.sort((a, b) => a.title.localeCompare(b.title));
}
