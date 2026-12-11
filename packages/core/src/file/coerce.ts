/**
 * Reading anything as a file: the envelope repaired here, each page's
 * document by `coerceDoc`, which this entry reaches by the main entry's
 * published name.
 */
import { type JsonCopy, jsonCopy, toJson } from '../coerce/json';
import type { CoerceNote, Notes } from '../coerce/notes';
import { describe, finishNotes, note } from '../coerce/notes';
import { COERCE_META_KEY, coerceDoc } from '../index';
import { LIMITS } from '../model/constants';
import type { DiagramDoc, Meta } from '../model/types';
import { MAX_ISSUES } from '../schema/issues';
import { FILE_LIMITS, isPageId, pageIds } from './limits';
import type { DiagramFile, DiagramPage } from './types';

/** One thing `coerceFile` changed: a note as `coerceDoc` gives it, with
 *  the page it is about. Paths are into the input, so a note about a
 *  page's document starts `pages[i].doc`. */
export interface FileNote extends CoerceNote {
  /** The id of the page the note is about, in the file returned. Absent
   *  for a note about the envelope itself. */
  page?: string;
}

/** The result of `coerceFile`. */
export interface CoerceFileResult {
  /** A valid file: `validateFile` accepts it. */
  file: DiagramFile;
  /** What was changed to get there, in the order found. Empty when the
   *  input was already a valid file. */
  notes: FileNote[];
  /** What the input was read as: `file` for an envelope with pages,
   *  `document` for a document, which became the one page of the file. A
   *  host that saves back what it opened may write a document again. */
  from: 'file' | 'document';
}

type Rec = Record<string, unknown>;

function isRec(value: unknown): value is Rec {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** `s` cut to `max` UTF-16 units, without splitting a surrogate pair. */
function cut(s: string, max: number): string {
  const code = s.charCodeAt(max - 1);
  return s.slice(0, code >= 0xd800 && code <= 0xdbff ? max - 1 : max);
}

/**
 * True when `value` is a file rather than a document: an object with a
 * `pages` list and no `nodes`. It looks at those two keys only, so it is
 * cheap enough to run on whatever was opened, and a file read by it may
 * still need `coerceFile`.
 */
export function isDiagramFile(value: unknown): value is DiagramFile {
  return (
    isRec(value) && Array.isArray(value.pages) && !Object.hasOwn(value, 'nodes')
  );
}

/** An empty document, for a page with none. */
function emptyDoc(): DiagramDoc {
  return { version: 1, nodes: [], edges: [] };
}

/** The notes, with what each page's own coercion said. */
class FileNotes {
  readonly notes: Notes = { list: [], more: 0 };

  add(path: readonly PropertyKey[], code: FileNote['code'], text: string) {
    note(this.notes, path, code, text);
  }

  /** Adds a page document's notes, each path put under `prefix`. */
  page(prefix: string, page: string, notes: readonly CoerceNote[]): void {
    for (const n of notes) {
      if (n.code === 'too-many-notes') {
        this.notes.more += Number.parseInt(n.message, 10) || 0;
        continue;
      }
      const item: FileNote = {
        ...n,
        path: n.path === '' ? prefix : `${prefix}.${n.path}`.replace('.[', '['),
        page,
      };
      if (this.notes.list.length < MAX_ISSUES) this.notes.list.push(item);
      else this.notes.more++;
    }
  }

  /** Puts the page on every note of a page added since `from`. */
  mark(from: number, page: string): void {
    for (let i = from; i < this.notes.list.length; i++) {
      const n = this.notes.list[i] as FileNote;
      if (n.page === undefined) n.page = page;
    }
  }

  done(): FileNote[] {
    return finishNotes(this.notes);
  }
}

/**
 * Turns any input into a valid file, keeping what is already valid
 * exactly as given and repairing the rest, and says what it changed. It is
 * to a file what `coerceDoc` is to a document.
 *
 * - It never throws, and its `file` always passes `validateFile`. A valid
 *   file comes back deep-equal, and `coerceFile(coerceFile(x).file).file`
 *   is `coerceFile(x).file`.
 * - A document, or anything that is not a file, becomes a file of one
 *   page, `page:1`, holding what `coerceDoc` makes of it (`from` says so).
 *   An object with `pages` and no `nodes` is read as a file.
 * - Each page's `doc` goes through `coerceDoc`, and its notes come back
 *   with paths under `pages[i].doc` and the page's id. A page written as a
 *   bare document is read as a page holding it.
 * - Page ids are kept by their first holder when they are usable; any
 *   other page is given the first free `page:<n>`. A file with no page is
 *   given one empty page, and pages past `FILE_LIMITS.pages` are left out.
 * - Fields this release does not know are kept under the file's
 *   `meta.$drawsmith`, as `coerceDoc` keeps a document's: the file's own
 *   by name, and a page's under `pages` by the page's id. A `version`
 *   other than 1 is read as far as it goes and kept there too.
 *
 * The returned file shares nothing with the input.
 */
export function coerceFile(input: unknown): CoerceFileResult {
  const notes = new FileNotes();
  try {
    return build(input, notes);
  } catch (error) {
    const fresh = new FileNotes();
    fresh.add(
      [],
      'invalid-input',
      `The input could not be read (${error instanceof Error ? error.message : 'unknown error'}); returned a file of one empty page.`
    );
    return {
      file: { version: 1, pages: [{ id: 'page:1', doc: emptyDoc() }] },
      notes: fresh.done(),
      from: 'file',
    };
  }
}

function build(input: unknown, notes: FileNotes): CoerceFileResult {
  if (
    !isRec(input) ||
    !Object.hasOwn(input, 'pages') ||
    Object.hasOwn(input, 'nodes')
  ) {
    const read = coerceDoc(input);
    notes.page('', 'page:1', read.notes);
    for (const n of notes.notes.list) n.path = n.path.replace(/^\./, '');
    return {
      file: { version: 1, pages: [{ id: 'page:1', doc: read.doc }] },
      notes: notes.done(),
      from: 'document',
    };
  }

  const copy = jsonCopy(notes.notes);
  const kept: Rec = {};
  const keptPages: Rec = {};
  const out: Rec = {};
  if (!Object.hasOwn(input, 'version')) {
    out.version = 1;
    notes.add(
      ['version'],
      'added-version',
      'No version: read as a version 1 file and wrote version 1.'
    );
  }
  let meta: Meta | undefined;
  for (const key of Object.keys(input)) {
    const path = [key];
    if (key === '__proto__') {
      notes.add(path, 'dropped-forbidden-key', 'Left out.');
      continue;
    }
    const value = input[key];
    if (key === '$schema') {
      if (typeof value === 'string' && value.length <= LIMITS.linkLength)
        out.$schema = value;
      else
        notes.add(
          path,
          'dropped-value',
          `Expected a schema address, got ${describe(value)}. Left out.`
        );
    } else if (key === 'version') {
      out.version = 1;
      if (value === '1')
        notes.add(path, 'converted', 'Read the string "1" as version 1.');
      else if (value !== 1) {
        const v = toJson(value, 2, path, copy);
        if (v !== undefined) kept.version = v;
        notes.add(
          path,
          'unsupported-version',
          `Version ${describe(value)} is not one this release reads. Read it as version 1 as far as it goes; the original value is kept under meta.`
        );
      }
    } else if (key === 'pages')
      out.pages = readPages(value, notes, keptPages, copy);
    else if (key === 'meta') {
      if (isRec(value)) meta = toJson(value, 0, path, copy) as Meta;
      else
        notes.add(
          path,
          'dropped-value',
          `Expected an object for meta, got ${describe(value)}. Left out.`
        );
      out.meta = undefined;
    } else {
      const v = toJson(value, 2, path, copy);
      if (v !== undefined) kept[key] = v;
      notes.add(
        path,
        'kept-unknown-field',
        `"${key}" is not a field this release knows; kept under meta.`
      );
    }
  }
  if (Object.keys(keptPages).length > 0) kept.pages = keptPages;
  if (Object.keys(kept).length > 0) meta = keepUnder(meta, kept, notes);
  if (meta === undefined || Object.keys(meta).length === 0) delete out.meta;
  else out.meta = meta;
  return {
    file: out as unknown as DiagramFile,
    notes: notes.done(),
    from: 'file',
  };
}

/** Writes what was kept into the file's reserved meta key, over what an
 *  earlier read kept there, the newest value of each key winning. */
function keepUnder(meta: Meta | undefined, kept: Rec, notes: FileNotes): Meta {
  const into: Meta = meta ?? {};
  const prev = Object.hasOwn(into, COERCE_META_KEY)
    ? into[COERCE_META_KEY]
    : undefined;
  if (prev !== undefined && !isRec(prev)) {
    notes.add(
      ['meta', COERCE_META_KEY],
      'repaired-meta',
      `meta.${COERCE_META_KEY} is reserved for values this release cannot read, but holds ${describe(prev)}; those values could not be kept.`
    );
    return into;
  }
  const merged: Rec = { ...(prev ?? {}) };
  for (const [key, value] of Object.entries(kept))
    merged[key] =
      key === 'pages' && isRec(merged.pages) && isRec(value)
        ? { ...merged.pages, ...value }
        : value;
  into[COERCE_META_KEY] = merged as Meta[string];
  return into;
}

/** Reads the list of pages, always giving at least one. */
function readPages(
  value: unknown,
  notes: FileNotes,
  keptPages: Rec,
  copy: JsonCopy
): DiagramPage[] {
  const entries: Rec[] = [];
  const at: number[] = [];
  if (!Array.isArray(value))
    notes.add(
      ['pages'],
      'dropped-value',
      `Expected a list of pages, got ${describe(value)}. Left out.`
    );
  else
    for (let i = 0; i < value.length; i++) {
      const entry: unknown = value[i];
      if (!isRec(entry)) {
        notes.add(
          ['pages', i],
          'dropped-element',
          `Expected a page, got ${describe(entry)}. Left out.`
        );
        continue;
      }
      if (entries.length === FILE_LIMITS.pages) {
        notes.add(
          ['pages', i],
          'dropped-element',
          `A file holds at most ${FILE_LIMITS.pages} pages; this page and those after it were left out.`
        );
        break;
      }
      entries.push(entry);
      at.push(i);
    }
  if (entries.length === 0) {
    notes.add(
      ['pages'],
      'added-field',
      'A file has at least one page; added an empty one.'
    );
    return [{ id: 'page:1', doc: emptyDoc() }];
  }

  // A page written as a bare document is read as a page holding it.
  const bare = entries.map(
    e =>
      !Object.hasOwn(e, 'doc') &&
      (Object.hasOwn(e, 'nodes') || Object.hasOwn(e, 'edges'))
  );
  const given = entries.map((e, k) =>
    bare[k] ? undefined : Object.hasOwn(e, 'id') ? e.id : undefined
  );
  const ids = pageIds(given);
  const firsts = new Set<string>();
  return entries.map((entry, k) => {
    const i = at[k] as number;
    const id = ids[k] as string;
    const from = notes.notes.list.length;
    if (bare[k]) {
      notes.add(
        ['pages', i],
        'converted',
        'Read a document written in place of a page as a page holding it.'
      );
      const read = coerceDoc(entry);
      notes.page(`pages[${i}]`, id, read.notes);
      notes.mark(from, id);
      return { id, doc: read.doc };
    }
    const raw = given[k];
    if (raw !== id)
      notes.add(
        ['pages', i, 'id'],
        isPageId(raw) && firsts.has(raw) ? 'renamed-id' : 'minted-id',
        isPageId(raw)
          ? `Another page has the id "${raw}"; this one is "${id}".`
          : `${raw === undefined ? 'No id' : `The id ${describe(raw)} is not a page id`}; this page is "${id}".`
      );
    if (isPageId(raw)) firsts.add(raw);
    const page: Rec = {};
    const keep: Rec = {};
    for (const key of Object.keys(entry)) {
      const path = ['pages', i, key];
      if (key === '__proto__') {
        notes.add(path, 'dropped-forbidden-key', 'Left out.');
        continue;
      }
      const value = entry[key];
      if (key === 'id') page.id = id;
      else if (key === 'name') {
        if (typeof value !== 'string')
          notes.add(
            path,
            'dropped-value',
            `Expected a name, got ${describe(value)}. Left out.`
          );
        else if (value.length > FILE_LIMITS.pageName) {
          page.name = cut(value, FILE_LIMITS.pageName);
          notes.add(
            path,
            'truncated',
            `A page name holds at most ${FILE_LIMITS.pageName} characters; cut it there.`
          );
        } else page.name = value;
      } else if (key === 'doc') {
        const read = coerceDoc(value);
        page.doc = read.doc;
        notes.page(`pages[${i}].doc`, id, read.notes);
      } else {
        const v = toJson(value, 4, path, copy);
        if (v !== undefined) keep[key] = v;
        notes.add(
          path,
          'kept-unknown-field',
          `"${key}" is not a field this release knows; kept under the file's meta.`
        );
      }
    }
    if (page.id === undefined) page.id = id;
    if (page.doc === undefined) {
      page.doc = emptyDoc();
      notes.add(
        ['pages', i, 'doc'],
        'added-field',
        'A page holds a document; added an empty one.'
      );
    }
    if (Object.keys(keep).length > 0) keptPages[id] = keep;
    notes.mark(from, id);
    // Keys in the order the format gives them: id, name, doc.
    return {
      id: page.id as string,
      ...(page.name === undefined ? {} : { name: page.name as string }),
      doc: page.doc as DiagramDoc,
    };
  });
}
