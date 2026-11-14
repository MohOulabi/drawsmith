import type { Id } from '../model/types';
import type { NotLaidOut } from './layout-doc';

/** Stable codes for what layout noticed or decided. Tools may branch on
 *  these; messages may change. */
export const LAYOUT_CODES = [
  /** A sequence diagram where some lifelines or messages have positions
   *  but not all of them do. The positions were not used: the whole
   *  sequence was laid out from its order. */
  'sequence-positions-ignored',
  /** Two sequence fragments whose message ranges overlap without one
   *  holding the other. Both were drawn over the messages they name, so
   *  their boxes cross. */
  'fragments-cross',
  /** A radial document (or a mind map) that is not one tree: some edges
   *  join a node to a second parent, close a cycle, loop back to their
   *  node, or end on a group. The tree was laid out without them and they
   *  were drawn as plain curves over it. */
  'radial-not-a-tree',
  /** A group drawn as a frame in a radial document whose members are not
   *  one whole branch. Its frame was fitted around its members where the
   *  branches put them, so it may cover other nodes. */
  'radial-group-not-subtree',
  /** A tree document that is not a forest: some edges join a node to a
   *  second parent, close a cycle, loop back to their node, or end on a
   *  group. The tree was laid out without them and they were routed round
   *  it as ordinary edges. */
  'tree-not-a-tree',
  /** A group drawn as a frame in a tree document whose members are not one
   *  whole subtree. Its frame was fitted round its members where the tree
   *  put them, so it may cover other nodes. */
  'tree-group-not-subtree',
  /** The document asked for a `custom:<name>` layout that is not in the
   *  layout registry given, or no registry was given. It was laid out
   *  layered instead. */
  'custom-layout-missing',
  /** A custom layout engine threw, or returned something that is not a
   *  document. It was laid out layered instead. */
  'custom-layout-failed',
  /** A custom layout engine left some visible nodes without a position. It
   *  was laid out layered instead. */
  'custom-layout-incomplete',
  /** A graph document where some visible nodes had a place and some did
   *  not: the nodes without one were placed beside their neighbours, and
   *  nodes kept from an earlier layout may have moved to make room. The
   *  outcome's `arranged` lists both. */
  'nodes-placed',
  /** Some visible nodes had no entry in the sizes given; the author's
   *  size, or the shape's default size, was used for them. */
  'missing-size',
  /** Some backdrops had no position. A backdrop is never placed by layout,
   *  so they were put at the origin. */
  'backdrop-unplaced',
  /** A group drawn as a frame has no members and no bounds of its own, so
   *  there is nowhere to draw it; it was left out, in a fresh layout as in
   *  a drawing from positions, so the two agree. */
  'empty-group',
  /** The layout engine could not run in a worker here, so it ran on the
   *  main thread. */
  'main-thread',
  /** The call was cancelled through its `AbortSignal` before it finished. */
  'aborted',
  /** The layout engine failed. The message says why. */
  'engine-failed',
  /** Sizing, before layout: text in a font that no face given to the
   *  measurer has was measured with the default face. A theme key (`mono`)
   *  is then drawn in the default font, as measured; a host family is
   *  drawn first with the default font after it, so it may not fit its
   *  box where the reader has it. One note per font, with its first
   *  element as `id`; `measure` gives these, not `layoutDoc`. */
  'font-not-measured',
  /** Sizing, before layout: text in a family the measurer has faces for,
   *  in a weight or style it has no face of its own for (a font set with
   *  400 and 700 and text at 600 italic). The page draws it from the
   *  nearest face, which is what measured it; where that face is lighter
   *  than a bold weight, or upright for italic, a browser thickens or
   *  slants it, which can draw wider than measured. One note per family
   *  and face, with its first element as `id`; `measure` gives these. */
  'font-face-missing',
  /** Sizing, before layout: an element sets a field this release reads and
   *  keeps but does not draw yet, so the drawing leaves it out. One note
   *  per element and field, with the element as `id` (none for the
   *  document's own fields); `measure` gives these, from the fields listed
   *  in `NOT_DRAWN`. */
  'not-drawn',
] as const;

/** A stable layout note code. */
export type LayoutCode = (typeof LAYOUT_CODES)[number];

/** One thing layout wants its caller to know. */
export interface LayoutNote {
  /** What kind of note it is. Stable across versions. */
  code: LayoutCode;
  /** A sentence for people and models. Not stable. */
  message: string;
  /** The element it is about, when it is about one. */
  id?: Id;
}

/** A note, with `id` only when there is one. */
export function layoutNote(
  code: LayoutCode,
  message: string,
  id?: Id
): LayoutNote {
  return id === undefined ? { code, message } : { code, message, id };
}

/** Ends a layout that was cancelled. */
export function aborted(notes: LayoutNote[]): NotLaidOut {
  notes.push(layoutNote('aborted', 'The layout was cancelled.'));
  return { ok: false, reason: 'aborted', notes };
}

/** Ends a layout whose engine failed, saying why. */
export function failed(notes: LayoutNote[], message: string): NotLaidOut {
  notes.push(layoutNote('engine-failed', message));
  return { ok: false, reason: 'failed', notes };
}
