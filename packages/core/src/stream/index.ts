/* Text that arrives while a person edits, merged with what they did: a
   pure function of plain documents, which the editor's writing loads on
   demand. */

export type {
  Given,
  Giver,
  MergeContext,
  MergeResult,
  StreamBase,
  WrittenElement,
} from './merge';
export { mergeArriving, startBase, tookPlaces, writtenIn } from './merge';
