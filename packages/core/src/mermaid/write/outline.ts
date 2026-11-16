/**
 * What the writers of the sectioned types (timelines and user journeys)
 * share: reading a document laid out as a tree into its title and its
 * roots, and the escaping of the text of one line.
 */
import type { DiagramDoc, DiagramNode, PaletteKey } from '../../model/types';
import { edgeFields, escapeText, type Notes } from './common';

/** The shape of a section's node: what marks a root as a section. The
 *  reader has its own copy, since `toMermaid` must load nothing the readers
 *  load; a test holds the two equal. */
export const SECTION_SHAPE = 'stadium';

/** The colour of a user journey's card for each score, 1 first, as the
 *  reader gives it (a test holds the two equal). */
export const SCORE_COLOURS: readonly PaletteKey[] = [
  'rose',
  'amber',
  'sky',
  'teal',
  'emerald',
];

/** A document read as an outline. */
export interface Outline {
  byId: Map<string, DiagramNode>;
  /** The nodes under each node, in the order of the edges. */
  children: Map<string, string[]>;
  /** The nodes no branch leads to, the title left out. */
  roots: DiagramNode[];
  /** The title: the first root, when it is a node of words alone with
   *  nothing under it. */
  title?: { node: DiagramNode; text: string };
}

/** A label as the text of one line: line breaks and the characters Mermaid
 *  would read as markup written as entity codes, and a colon that would
 *  split the line (those matching `splitting`) as a code too. `first` is for
 *  text that starts a line, where a keyword or a comment mark must not be
 *  read as one. `extra` lists more characters to write as codes. */
export function lineText(
  label: string,
  first: boolean,
  splitting: RegExp = /:(?=\s|$)/g,
  extra = ''
): string {
  let out = escapeText(label.trim(), extra).replace(splitting, '#58;');
  if (first) {
    if (/^(title|section)(\s|$)/.test(out))
      out = `#${out.charCodeAt(0)};${out.slice(1)}`;
    else if (/^[%:]/.test(out)) out = `#${out.charCodeAt(0)};${out.slice(1)}`;
  }
  return out === '' ? '#160;' : out;
}

/**
 * Reads the edges of `doc` as a tree, with a note for each one that is not
 * a branch of it (`what` names the type in the note), and finds the title.
 */
export function readOutline(
  doc: DiagramDoc,
  notes: Notes,
  what: string
): Outline {
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const parent = new Map<string, string>();
  const children = new Map<string, string[]>();
  const reaches = (from: string, to: string): boolean => {
    for (let p: string | undefined = to; p !== undefined; p = parent.get(p))
      if (p === from) return true;
    return false;
  };
  for (const e of doc.edges) {
    edgeFields(e, notes);
    if (!byId.has(e.from) || !byId.has(e.to)) {
      notes.add(
        'skipped',
        `Edge "${e.id}" does not join two nodes; it was left out.`,
        e.id
      );
      continue;
    }
    if (parent.has(e.to) || e.from === e.to || reaches(e.to, e.from)) {
      notes.add(
        'skipped',
        `Edge "${e.id}" is not a branch of the tree (a second parent, a loop or a cycle); ${what} holds only the tree, so it was left out.`,
        e.id
      );
      continue;
    }
    parent.set(e.to, e.from);
    children.set(e.from, [...(children.get(e.from) ?? []), e.to]);
    if (
      e.label !== undefined ||
      e.fromLabel !== undefined ||
      e.toLabel !== undefined
    )
      notes.dropped('A line label', e.id);
    if ((e.toHead ?? 'solid') !== 'none' || (e.fromHead ?? 'none') !== 'none')
      notes.dropped('An arrowhead', e.id);
  }

  let roots = doc.nodes.filter(n => !parent.has(n.id));
  const head = roots[0];
  if (head?.shape === 'text' && !children.has(head.id)) {
    roots = roots.slice(1);
    return {
      byId,
      children,
      roots,
      title: { node: head, text: head.label ?? '' },
    };
  }
  return { byId, children, roots };
}
