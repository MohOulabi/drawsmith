import { createConnect } from './connect';
import { createMarquee } from './marquee';
import { createMove } from './move';
import { createPan } from './pan';
import { createResize } from './resize';
import { createTextEdit } from './text';
import type { GestureFactory } from './types';

export type {
  GestureContext,
  GestureFactory,
  LiveEdit,
  PointerInput,
  PressInput,
  SessionGesture,
  Target,
} from './types';

/** The session's gestures, in the order a press is offered to them: the
 *  first that takes it runs it. */
export const GESTURES: readonly GestureFactory[] = [
  // First: a press while a field is open ends the edit before any other
  // gesture reads the document, then goes on to them.
  createTextEdit,
  createPan,
  createResize,
  createMove,
  createMarquee,
  createConnect,
];
