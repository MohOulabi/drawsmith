import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BUILTIN_COMMANDS } from '@drawsmith/core/edit';
import { readFunctions, readInterface } from './api';
import type { FieldEntry, NameEntry } from './data';
import { refId } from './ids';
import { memberId, type ReferenceModel } from './model';
import { GUIDE_ENTRIES, namesIn, sectionOf } from './names';
import { FORMAT_SECTIONS, type JsonSchema, VALUE_TYPES } from './sections';
import { ENTRIES } from './type-doc';

/*
 * Making the index of names, with the TypeScript compiler over the built
 * declarations: run once before the build by `scripts/reference-data.ts`,
 * never inside it, since a compiler program in every build worker costs
 * gigabytes.
 */

/** The repository's root and the docs' folder, from the site's folder. */
const ROOT = join(process.cwd(), '..');
const CONTENT = join(process.cwd(), 'content/docs');

/** Every MDX file under the docs, with the address it is served at. */
function pages(): { file: string; page: string }[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return walk(path);
      return entry.name.endsWith('.mdx') ? [path] : [];
    });
  return walk(CONTENT).map(file => ({
    file,
    page: `/docs/${relative(CONTENT, file)}`
      .replace(/\.mdx$/, '')
      .replace(/\/index$/, ''),
  }));
}

/** The value of one attribute of a component written in MDX. */
function attribute(tag: string, name: string): string | undefined {
  return new RegExp(`\\b${name}=['"]([^'"]+)['"]`).exec(tag)?.[1];
}

/** The fields of a public name that is an object type, for the anchors
 *  its reference entry gives each one. */
export function fieldNames(entry: string, name: string): string[] {
  const path = ENTRIES[entry];
  if (!path) return [];
  try {
    return readInterface(path, name).map(f => f.name);
  } catch {
    return [];
  }
}

/** The index of names, made from every reference page: each name with its
 *  entry, and the fields of each section, for a field named alone. */
export function computeNameIndex(model?: ReferenceModel): {
  names: Record<string, NameEntry>;
  fields: FieldEntry[];
} {
  const out = new Map<string, NameEntry>();
  const found: FieldEntry[] = [];
  const add = (name: string, page: string, anchor: string, field = false) => {
    const entry = { href: `${page}#${anchor}`, page };
    if (field) found.push({ section: sectionOf(page), name, entry });
    else if (!out.has(name)) out.set(name, entry);
  };
  // The reference area first: every name's entry there is its home, and
  // each field, prop and parameter has an anchor of its own.
  for (const pkg of model?.packages ?? [])
    for (const page of pkg.pages)
      for (const group of page.groups)
        for (const item of group.items) {
          if (item.passedOn) continue;
          add(item.name, page.address, item.name);
          const doc = item.doc;
          if (!doc) continue;
          const props =
            item.kind === 'component' ? (doc.params[0]?.open ?? []) : [];
          for (const f of [...doc.fields, ...props]) {
            if (f.foreign) continue;
            add(
              `${item.name}.${f.name}`,
              page.address,
              memberId(item.name, f.name)
            );
            add(f.name, page.address, memberId(item.name, f.name), true);
          }
        }
  for (const { file, page } of pages()) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/<ApiEntries\b[\s\S]*?\/>/g)) {
      const entry = attribute(m[0], 'entry') ?? '';
      for (const name of namesIn(m[0])) {
        add(name, page, refId('api', name));
        for (const f of fieldNames(entry, name)) {
          add(`${name}.${f}`, page, refId('api', name, f));
          add(f, page, refId('api', name, f), true);
        }
      }
    }
    for (const m of text.matchAll(/<PropsReference\b[^>]*>/g)) {
      const types = attribute(m[0], 'types') ?? '';
      const name = attribute(m[0], 'name') ?? '';
      const id = attribute(m[0], 'id') ?? '';
      add(name, page, refId('props', id));
      for (const f of readInterface(types, name)) {
        add(`${name}.${f.name}`, page, refId('prop', id, f.name));
        add(f.name, page, refId('prop', id, f.name), true);
      }
    }
    for (const m of text.matchAll(/<HookReference\b[^>]*>/g)) {
      const entry = attribute(m[0], 'entry') ?? '';
      const path = ENTRIES[entry];
      if (!path) continue;
      for (const hook of readFunctions(path, n => /^use[A-Z]/.test(n)))
        add(hook.name, page, refId('hook', hook.name));
    }
    if (/<CommandReference\b/.test(text))
      for (const name of Object.keys(BUILTIN_COMMANDS))
        add(name, page, refId('command', name));
    if (/<FormatReference\b/.test(text)) {
      const schema = JSON.parse(
        readFileSync(join(ROOT, 'packages/core/dist/schema.json'), 'utf8')
      ) as JsonSchema;
      add('DiagramDoc', page, 'document');
      for (const section of FORMAT_SECTIONS) {
        const def = section.def ? schema.$defs?.[section.def] : schema;
        const type = section.def ?? 'DiagramDoc';
        add(type, page, section.id);
        for (const f of Object.keys(def?.properties ?? {}))
          add(`${type}.${f}`, page, refId('field', section.id, f));
      }
      for (const name of VALUE_TYPES) add(name, page, refId('value', name));
    }
  }
  for (const [name, href] of Object.entries(GUIDE_ENTRIES))
    if (!out.has(name)) out.set(name, { href, page: href.replace(/#.*$/, '') });
  return { names: Object.fromEntries(out), fields: found };
}
