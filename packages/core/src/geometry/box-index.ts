import Flatbush from 'flatbush';
import type { Rect } from './types';

/**
 * Boxes numbered from 0, and a way to find the ones that meet a rectangle
 * without looking at every box. The diagram index asks only this, so a
 * static index built once (below) and an index that changes as an editor
 * moves things can both sit behind it.
 */
export interface BoxIndex {
  /** How many boxes there are. */
  readonly size: number;
  /** The numbers of the boxes that share at least a point with the
   *  rectangle from (minX, minY) to (maxX, maxY), in no particular order. */
  search(minX: number, minY: number, maxX: number, maxY: number): number[];
}

/** Makes a `BoxIndex` over boxes numbered by their place in the list. */
export type BoxIndexFactory = (boxes: readonly Rect[]) => BoxIndex;

const EMPTY: BoxIndex = { size: 0, search: () => [] };

/**
 * A static index over `boxes`: a packed Hilbert R-tree (flatbush) in one
 * typed array, built once and never changed. Building 15,000 boxes takes a
 * few milliseconds; a diagram that changes builds a new one.
 */
export function packBoxes(boxes: readonly Rect[]): BoxIndex {
  if (boxes.length === 0) return EMPTY;
  const tree = new Flatbush(boxes.length);
  for (const b of boxes) tree.add(b.x, b.y, b.x + b.w, b.y + b.h);
  tree.finish();
  return {
    size: boxes.length,
    search: (minX, minY, maxX, maxY) => tree.search(minX, minY, maxX, maxY),
  };
}
