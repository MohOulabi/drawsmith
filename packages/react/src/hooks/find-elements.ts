/* Finding elements by their words: the one rule an element list's filter,
   a find field and a host's own search share, so they all give the same
   answer for the same document and query. */

import type { DiagramDoc, Id } from '@drawsmith/core';
import { useMemo } from 'react';
import { useRootContext, useStoreSelector } from './context';
import { type ElementListItem, elementTree } from './use-element-list';

/** Which of an element's words a query was found in: `name` is the name
 *  a list shows (the element's own `name`, which nothing draws); `label`
 *  is words drawn on a node or an edge (its label, an edge's end labels,
 *  a box's stereotype); `title` is a group's title (`label` on a group,
 *  drawn as a frame's title); `row` is a row of a class or entity box. */
export type MatchField = 'name' | 'label' | 'title' | 'row';

/** One piece of an element's words a query was found in. */
export interface TextMatch {
  readonly field: MatchField;
  /** The words as the document holds them. */
  readonly text: string;
  /** Where the first occurrence starts and ends in `text`, in UTF-16
   *  code units, for marking it. */
  readonly start: number;
  readonly end: number;
}

/** An element the query was found in. */
export interface ElementMatch {
  readonly id: Id;
  readonly kind: ElementListItem['kind'];
  /** Every piece of its words the query was found in, name first, then
   *  label or title, then rows in the order they are drawn. Never empty. */
  readonly found: readonly TextMatch[];
}

/** Text folded for matching, with where each folded character came from:
 *  `from[i]` and `to[i]` are where the original character that gave
 *  folded character `i` starts and ends. */
interface Folded {
  readonly text: string;
  readonly from: readonly number[];
  readonly to: readonly number[];
}

/** Arabic letters written several ways that a reader takes as one. The
 *  hamza and madda over or under a letter are marks, so decomposing takes
 *  them off (أ إ آ become ا, ؤ becomes و, ئ becomes ي) before this map. */
const ARABIC: Readonly<Record<string, string>> = {
  // Alef wasla.
  ٱ: 'ا',
  // Alef maqsura, and the Persian yeh, are read as yeh.
  ى: 'ي',
  ی: 'ي',
  // Teh marbuta is read as heh, as it sounds at the end of a word.
  ة: 'ه',
  // The Persian keheh is kaf.
  ک: 'ك',
  // Tatweel only stretches a word.
  ـ: '',
};

/** One character folded: lower case, decomposed by compatibility (so a
 *  ligature or an Arabic presentation form reads as its letters), every
 *  mark taken off (accents, and Arabic's short vowels and shadda), the
 *  Arabic letters above made one, and Arabic-Indic digits read as 0 to 9.
 *  Any run of white space is one space, joined by the caller. */
function foldChar(ch: string): string {
  const code = ch.codePointAt(0) ?? 0;
  // Arabic-Indic and extended Arabic-Indic digits.
  if (code >= 0x660 && code <= 0x669) return String(code - 0x660);
  if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0);
  let out = '';
  for (const c of ch.toLowerCase().normalize('NFKD')) {
    if (/\p{M}/u.test(c)) continue;
    out += ARABIC[c] ?? c;
  }
  return out;
}

/** `text` folded for matching (see `foldChar`), with white space runs
 *  made one space. */
function fold(text: string): Folded {
  let out = '';
  const from: number[] = [];
  const to: number[] = [];
  let i = 0;
  let space = false;
  for (const ch of text) {
    const next = i + ch.length;
    if (/\s/u.test(ch)) {
      if (!space && out.length > 0) {
        out += ' ';
        from.push(i);
        to.push(next);
      }
      space = true;
    } else {
      space = false;
      const folded = foldChar(ch);
      // A mark after a letter (a vowel over it) is part of that letter
      // when the letter is marked.
      if (!folded && to.length > 0) to[to.length - 1] = next;
      for (const c of folded) {
        out += c;
        // A character that folds to several (ﬁ to fi) maps each back to
        // the whole of it.
        for (let k = 0; k < c.length; k++) {
          from.push(i);
          to.push(next);
        }
      }
    }
    i = next;
  }
  return { text: out, from, to };
}

/** A query as it is matched: folded, trimmed. */
function foldQuery(query: string): string {
  return fold(query).text.trim();
}

/** One piece of an element's words, ready to be searched. */
interface Searchable {
  readonly field: MatchField;
  readonly text: string;
  readonly folded: Folded;
}

/** An element with its words, in the order a list reads them. */
interface Entry {
  readonly id: Id;
  readonly kind: ElementListItem['kind'];
  readonly words: readonly Searchable[];
}

/** The elements of a document with their folded words, made once per
 *  document: each query after the first only searches. */
const PREPARED = new WeakMap<DiagramDoc, readonly Entry[]>();

function prepare(doc: DiagramDoc): readonly Entry[] {
  const known = PREPARED.get(doc);
  if (known) return known;
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  const edges = new Map(doc.edges.map(e => [e.id, e]));
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const entries: Entry[] = [];
  const piece = (
    list: Searchable[],
    field: MatchField,
    text: string | undefined
  ) => {
    if (text) list.push({ field, text, folded: fold(text) });
  };
  // The order the element list reads: front first, each group before
  // what it holds. The tree is the list's own, so the two never differ.
  const walk = (items: readonly ElementListItem[]) => {
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i] as ElementListItem;
      const words: Searchable[] = [];
      if (item.kind === 'node') {
        const n = nodes.get(item.id);
        piece(words, 'name', n?.name);
        piece(words, 'label', n?.label);
        piece(words, 'label', n?.stereotype);
        for (const rows of n?.compartments ?? [])
          for (const row of rows) piece(words, 'row', row);
      } else if (item.kind === 'edge') {
        const e = edges.get(item.id);
        piece(words, 'name', e?.name);
        piece(words, 'label', e?.label);
        piece(words, 'label', e?.fromLabel);
        piece(words, 'label', e?.toLabel);
      } else {
        const g = groups.get(item.id);
        piece(words, 'name', g?.name);
        piece(words, 'title', g?.label);
      }
      entries.push({ id: item.id, kind: item.kind, words });
      walk(item.children);
    }
  };
  walk(elementTree(doc, []));
  PREPARED.set(doc, entries);
  return entries;
}

/**
 * The elements whose words hold `query`, in the order an element list
 * reads them (front first, each group before what it holds), each with
 * every piece of its words the query was found in. The words are an
 * element's name, its label (an edge's end labels and a box's stereotype
 * too), a group's title and the rows of a class or entity box; an edge
 * with no words of its own is not found by the names of its ends. Case,
 * accents and Arabic's short vowels are ignored, the ways of writing alef
 * with hamza or madda are one, as are alef maqsura and yeh, and teh
 * marbuta and heh; tatweel is ignored, Arabic-Indic digits are read as 0
 * to 9, and runs of white space are one space. A query of white space
 * only finds nothing. Hidden elements are found too. Fast enough to run
 * on every key at thousands of elements: the words are prepared once per
 * document.
 */
export function findElements(
  doc: DiagramDoc,
  query: string
): readonly ElementMatch[] {
  const q = foldQuery(query);
  if (!q) return [];
  const out: ElementMatch[] = [];
  for (const entry of prepare(doc)) {
    const found: TextMatch[] = [];
    for (const w of entry.words) {
      const at = w.folded.text.indexOf(q);
      if (at < 0) continue;
      const start = w.folded.from[at] ?? 0;
      const end = w.folded.to[at + q.length - 1] ?? w.text.length;
      found.push({ field: w.field, text: w.text, start, end });
    }
    if (found.length > 0) out.push({ id: entry.id, kind: entry.kind, found });
  }
  return out;
}

/** `findElements` over the document of the `EditorRoot` this is in:
 *  found again when the document or the query changes, and the same
 *  array while neither does. */
export function useFindElements(query: string): readonly ElementMatch[] {
  const { store } = useRootContext('useFindElements');
  const doc = useStoreSelector(store, s => s.doc, []);
  return useMemo(() => findElements(doc, query), [doc, query]);
}
