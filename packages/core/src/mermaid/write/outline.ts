/**
 * What the writers of the sectioned types (timelines and user journeys)
 * share: reading a document of stacks into its title and the parts its
 * board holds, and the escaping of the text of one line.
 */
import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  PaletteKey,
} from '../../model/types';
import { edgeFields, escapeText, groupTree, type Notes } from './common';

/* What the readers (`mermaid/headings.ts`) are built on, kept here as well
   so that the writers share no module with them; a test holds the two
   equal. */

/** The id of the group that stacks a timeline's or a journey's parts. */
export const BOARD_ID = 'board';

/** Space between the parts a board holds. */
export const BOARD_GAP = 32;

/** How wide every event of a timeline is. */
export const EVENT_WIDTH = 160;

/** The colour of a user journey's card for each score, 1 first, as the
 *  reader gives it. */
export const SCORE_COLOURS: readonly PaletteKey[] = [
  'rose',
  'amber',
  'sky',
  'teal',
  'emerald',
];

/** One thing a group holds: a node, or a group with what it holds. */
export type Part =
  | { node: DiagramNode }
  | { group: DiagramGroup; parts: Part[] };

/** A document read as a board. */
export interface Board {
  /** The title: the first node of words alone before the board. */
  title?: { node: DiagramNode; text: string };
  /** The groups not drawn that wrap the board, outer first: with a
   *  title, `timeline` or `journey`, then the board itself. */
  wrappers: DiagramGroup[];
  /** What the board holds, in the order a stack seats it: nodes in
   *  `nodes` order, then groups in `groups` order. */
  parts: Part[];
}

/** Every node a part holds, at any depth, in the order seated. */
export function nodesIn(part: Part): DiagramNode[] {
  if ('node' in part) return [part.node];
  return part.parts.flatMap(nodesIn);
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
 * Reads `doc` as a board: the groups not drawn that hold nothing but one
 * more group (and the title) are unwrapped, and what is left is the
 * board's parts, each a node or a group with its own. Every line is
 * reported as left out, since `what` (the type, named in the note) has
 * none.
 */
export function readBoard(doc: DiagramDoc, notes: Notes, what: string): Board {
  const tree = groupTree(doc.groups ?? []);
  const known = new Set((doc.groups ?? []).map(g => g.id));
  const nodesOf = new Map<string | undefined, DiagramNode[]>();
  for (const n of doc.nodes) {
    const at =
      n.group !== undefined && known.has(n.group) ? n.group : undefined;
    nodesOf.set(at, [...(nodesOf.get(at) ?? []), n]);
  }
  const partsOf = (id: string | undefined): Part[] => [
    ...(nodesOf.get(id) ?? []).map(node => ({ node })),
    ...(tree.get(id) ?? []).map(group => ({
      group,
      parts: partsOf(group.id),
    })),
  ];

  let parts = partsOf(undefined);
  let title: Board['title'];
  const wrappers: DiagramGroup[] = [];
  for (;;) {
    const first = parts[0];
    if (!title && first && 'node' in first && first.node.shape === 'text') {
      title = { node: first.node, text: first.node.label ?? '' };
      parts = parts.slice(1);
    }
    const only = parts[0];
    if (parts.length !== 1 || !only || 'node' in only) break;
    if (only.group.frame !== false) break;
    wrappers.push(only.group);
    parts = only.parts;
  }

  for (const e of doc.edges) {
    edgeFields(e, notes);
    notes.dropped(`A line (${what} has none)`, e.id);
    if (e.label !== undefined) notes.dropped('A line label', e.id);
  }
  return { ...(title ? { title } : {}), wrappers, parts };
}
