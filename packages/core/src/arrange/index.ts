/* The layout keeper: pure functions over plain boxes, frames and the
   connections between them, with no idea of documents. Boxes that have a
   place keep it; new boxes are placed beside their neighbours; overlaps
   are removed by moving boxes as little as possible, with the solver
   ported from WebCola (see vpsc.ts and separate.ts). See arrange.ts for
   the order of work. */

export { arrange } from './arrange';
export { freeSpot } from './free-spot';
export type {
  ArrangeBox,
  ArrangeFrame,
  ArrangeInput,
  ArrangeLink,
  Arrangement,
  ArrangeOptions,
  Flow,
  Placed,
  Rect,
} from './types';
