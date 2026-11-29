/* The `@drawsmith/core/make-room` entry point: which shapes move down, and
   by how much, when an edit makes a node taller. It is an entry of its own
   so an editor that does not make room never loads it. */
export type { Grown, RoomMove, RoomPlan, RoomStretch } from './plan';
export { makeRoomPlan } from './plan';
