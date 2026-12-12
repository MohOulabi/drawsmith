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
  /** The document asked for a `custom:<name>` layout, or the host's
   *  default named one, that is not among the layouts given. It was laid
   *  out layered instead. */
  'custom-layout-missing',
  /** A custom layout engine threw, or returned something that is not a
   *  document. It was laid out layered instead. */
  'custom-layout-failed',
  /** A custom layout engine left some laid-out nodes without a position.
   *  It was laid out layered instead. */
  'custom-layout-incomplete',
  /** Something a custom layout engine said about its own result (the
   *  `notes` it returned). The message is the engine's. */
  'custom-layout-note',
  /** A custom layout engine gave routes of its own that cannot be drawn:
   *  fewer than two points, or a point that is not a number. The edge
   *  router drew those lines instead. */
  'custom-route-unusable',
  /** The document names a kind of the host's own (`kind:
   *  'custom:<name>'`) that is not among the kinds given. It was laid out
   *  and drawn as a plain document is, by its `layout`, and is kept as it
   *  is. */
  'kind-not-known',
  /** The document names a layout, and its kind, one of the host's own,
   *  has another: the kind's was used. */
  'layout-ignored',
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
  /** Sizing, before layout: a node names an icon that no icon set given
   *  draws (no set was given, none has the name, or the glyph it gives
   *  cannot be drawn), so the node is drawn as if it named none. One note
   *  per icon name, with the first node that names it as `id`; `measure`
   *  gives these. An actor's `user` is never reported, since it has a
   *  figure of the engine's own. */
  'icon-not-drawn',
  /** Sizing, before layout: a node names a `custom:<name>` shape that no
   *  shape definition given draws (none was given, or none has the name),
   *  so the node is drawn as a rectangle. One note per shape name, with
   *  the first node that names it as `id`; `measure` gives these. */
  'shape-not-drawn',
  /** Sizing, before layout: a node or a group names a shadow
   *  (`style.shadow`) that the theme does not draw: it defines none of
   *  that name, gives it no colour, or gives it numbers that cannot be
   *  drawn. The element is drawn without a shadow. One note per name,
   *  with the first element that names it as `id`; `measure` gives
   *  these. */
  'shadow-not-drawn',
  /** A node's `angle` is not drawn, because the document places its own
   *  nodes (a sequence diagram, a radial layout, or a host's layout that
   *  sets every place itself: one note for the document, with the first
   *  such node as `id`) or because the node is a fork or join bar (one
   *  note per bar). The node is drawn unturned and the angle is kept.
   *  `measure` gives these, and layout gives the one for a host's
   *  layout, which only it knows of. */
  'angle-not-drawn',
  /** A node's `flipX` or `flipY` is not drawn: where its angle would not
   *  be (one note for a document that places its own nodes, one per fork
   *  or join bar), or because a mirror would show nothing of it (words
   *  alone, an icon, a box with compartments, or a shape whose definition
   *  says `flips: false`, one note per node). A member of a stack gets
   *  none. The node is drawn unmirrored and the flags are kept. `measure`
   *  gives these, and layout gives the one for a host's layout. */
  'flip-not-drawn',
  /** Sizing, before layout: an element sets a field this release reads and
   *  keeps but does not draw yet, so the drawing leaves it out. One note
   *  per element and field, with the element as `id` (none for the
   *  document's own fields); `measure` gives these, from the fields listed
   *  in `NOT_DRAWN`. */
  'not-drawn',
  /** Auto layout or Tidy up was asked of a diagram with swimlanes (frames
   *  placed by hand edge to edge, as `lanesOf` finds them), or of a
   *  selection that reaches one, and left it exactly as it was: laying it
   *  out would take the lanes' stored bounds off, and tidying would fit
   *  each lane round its steps, so the lanes would come apart. `laneRefusal`
   *  in `@drawsmith/core/edit` gives it, and the command line's `layout`
   *  reports it for a fresh layout. It holds until a layout for lanes
   *  exists. Not given by `layoutDoc`, which draws lanes from their
   *  bounds as it draws any frame. */
  'lanes-kept',
] as const;

/** A stable layout note code. */
export type LayoutCode = (typeof LAYOUT_CODES)[number];

/** One thing layout wants its caller to know. */
export interface LayoutNote {
  /** What kind of note it is. Stable across versions. */
  code: LayoutCode;
  /** `warning` when something is drawn otherwise than the document asks,
   *  or not at all; `info` when layout only says what it did. Each code
   *  has one severity. */
  severity: 'warning' | 'info';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** The element it is about, when it is about one. */
  id?: Id;
}

/** The codes whose notes are `info`. Every other code is a `warning`. */
const INFO_CODES: ReadonlySet<LayoutCode> = new Set<LayoutCode>([
  'nodes-placed',
  'layout-ignored',
  'main-thread',
  'lanes-kept',
]);

/** A note, with `id` only when there is one. */
export function layoutNote(
  code: LayoutCode,
  message: string,
  id?: Id
): LayoutNote {
  const severity = INFO_CODES.has(code) ? 'info' : 'warning';
  return id === undefined
    ? { code, severity, message }
    : { code, severity, message, id };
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
