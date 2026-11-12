import type { Id } from '../model/types';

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
  /** The document asked for a radial layout (or is a mind map, which
   *  implies one). Radial layout is not built yet; it was laid out layered
   *  instead. */
  'radial-as-layered',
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
  /** Some visible nodes had no entry in the sizes given; the author's
   *  size, or the shape's default size, was used for them. */
  'missing-size',
  /** A group drawn as a frame has no members and no bounds of its own in a
   *  document whose nodes all have positions, so there is nowhere to draw
   *  it; it was left out. */
  'empty-group',
  /** The layout engine could not run in a worker here, so it ran on the
   *  main thread. */
  'main-thread',
  /** The call was cancelled through its `AbortSignal` before it finished. */
  'aborted',
  /** The layout engine failed. The message says why. */
  'engine-failed',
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
