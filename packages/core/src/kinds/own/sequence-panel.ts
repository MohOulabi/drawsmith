/* The sequence kind's rows in an inspector: a lifeline's header size,
   tail, space before it and header drop, and a message's kind, space
   above it and the side its loop is drawn on. Each is a `KindPanelRow`
   written with the built-in commands (`patch`, `resize`, `moveLifeline`,
   `moveMessage`), as a host's kind would write it. */

import type { Rect } from '../../geometry/types';
import { type SequenceDrawn, sequenceSnap } from '../../model/sequence-snap';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
  Point,
} from '../../model/types';
import type { KindFieldValue, KindPanelRow, KindSize } from '../kind';
import type { KindDrawn } from '../moves';
import { lifelinesOf, messagesOf } from './sequence-place';

type Element = DiagramNode | DiagramEdge | DiagramGroup;

/**
 * The room of lifeline or message `id` and of the one after it, when `id`
 * is given `room` (null: none) and everything after it stays where it
 * is: the next takes back the difference.
 */
export function roomsKeepingRest(
  doc: DiagramDoc,
  id: Id,
  room: number | null
): Record<Id, number | null> {
  const messages = messagesOf(doc);
  const list: readonly { id: Id; room?: number }[] = messages.some(
    m => m.id === id
  )
    ? messages
    : lifelinesOf(doc);
  const k = list.findIndex(l => l.id === id);
  const was = list[k]?.room ?? 0;
  const out: Record<Id, number | null> = { [id]: room };
  // Less than none counts only after a part that holds room.
  const prev = list[k - 1];
  if (room !== null && room < 0 && prev && prev.room === undefined)
    out[prev.id] = 0;
  const next = list[k + 1];
  if (!next) return out;
  const given = (next.room ?? 0) + was - (room ?? 0);
  out[next.id] = given === 0 && next.room === undefined ? null : given;
  // Less than none counts only after a lifeline that holds room.
  if (given < 0 && room === null) out[id] = 0;
  return out;
}

/** The lifeline `el` is, drawn, or undefined. */
function lifeline(
  el: Element,
  unit: KindDrawn
): { node: DiagramNode; box: Rect & { stem?: number } } | undefined {
  const node = unit.node(el.id);
  const box = unit.boxes.get(el.id);
  return node?.shape === 'lifeline' && box ? { node, box } : undefined;
}

/** The message `el` is, or undefined. */
function message(el: Element, unit: KindDrawn): DiagramEdge | undefined {
  const edge = unit.edge(el.id);
  return edge?.variant === 'message' ? edge : undefined;
}

/** What is drawn, as `sequenceSnap` reads it. */
function snapDrawn(unit: KindDrawn): SequenceDrawn {
  const boxes: Record<Id, Rect> = {};
  const lines: Record<Id, readonly Point[]> = {};
  for (const [id, box] of unit.boxes) boxes[id] = box;
  for (const [id, points] of unit.lines) lines[id] = points;
  return { boxes, lines };
}

/** `value` as a number, or null for a reset. */
function numberOr(value: KindFieldValue | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** A lifeline's rows, under the heading `place`. */
const LIFELINE_ROWS: readonly KindPanelRow[] = [
  {
    field: 'header-size',
    type: 'size',
    section: 'place',
    min: 1,
    needs: ['resize'],
    read: (el, unit) => {
      const found = lifeline(el, unit);
      return found
        ? {
            w: found.node.w ?? found.box.w,
            h: found.node.h ?? found.box.h,
          }
        : undefined;
    },
    isSet: el => {
      const node = el as DiagramNode;
      return node.w !== undefined || node.h !== undefined;
    },
    command: 'patch',
    args: (value, el) => {
      const size = value as KindSize | null;
      return {
        id: el.id,
        set: size
          ? {
              w: Math.max(1, Math.round(size.w) || 1),
              h: Math.max(1, Math.round(size.h) || 1),
            }
          : { w: null, h: null },
      };
    },
  },
  {
    field: 'tail',
    type: 'number',
    section: 'place',
    min: 0,
    needs: ['resize'],
    read: (el, unit) => {
      const found = lifeline(el, unit);
      return found ? (found.node.stem ?? found.box.stem ?? 0) : undefined;
    },
    isSet: el => (el as DiagramNode).stem !== undefined,
    command: 'resize',
    args: (value, el, unit) => {
      const v = numberOr(value);
      if (v === null) return { id: el.id, stem: null };
      // Never shorter than the last thing on the lifeline, as a drag of
      // its handle stops there.
      const stem =
        unit.boxes.size > 0
          ? sequenceSnap(
              unit.doc,
              { kind: 'tail', id: el.id, length: v },
              snapDrawn(unit)
            ).length
          : v;
      return { id: el.id, stem };
    },
  },
  {
    field: 'space-before',
    type: 'number',
    section: 'place',
    needs: ['move'],
    // The first lifeline has no space before it: it stands where its
    // diagram does.
    read: (el, unit) => {
      const found = lifeline(el, unit);
      return found && lifelinesOf(unit.doc)[0]?.id !== el.id
        ? (found.node.room ?? 0)
        : undefined;
    },
    isSet: el => (el as DiagramNode).room !== undefined,
    command: 'moveLifeline',
    args: (value, el, unit) => ({
      id: el.id,
      rooms: roomsKeepingRest(unit.doc, el.id, numberOr(value)),
    }),
  },
  {
    field: 'header-drop',
    type: 'number',
    section: 'place',
    needs: ['move'],
    read: (el, unit) => {
      const found = lifeline(el, unit);
      return found ? (found.node.drop ?? 0) : undefined;
    },
    isSet: el => (el as DiagramNode).drop !== undefined,
    command: 'moveLifeline',
    args: (value, el, unit) => {
      const v = numberOr(value);
      if (v === null) return { id: el.id, drop: null };
      // Never below the first thing on the lifeline, as a drag of its
      // header stops there; below zero stands it above the top row.
      const drop =
        unit.boxes.size > 0
          ? sequenceSnap(
              unit.doc,
              { kind: 'header', id: el.id, drop: v },
              snapDrawn(unit)
            ).drop
          : v;
      return { id: el.id, drop };
    },
  },
];

/** A message's rows, under the heading `message`. */
const MESSAGE_ROWS: readonly KindPanelRow[] = [
  {
    field: 'messageType',
    type: 'choice',
    section: 'message',
    choices: ['sync', 'async', 'return'],
    read: (el, unit) => {
      const edge = message(el, unit);
      return edge ? (edge.messageType ?? 'sync') : undefined;
    },
    command: 'patch',
    args: (value, el) => ({
      id: el.id,
      set: { messageType: value === 'sync' ? null : value },
    }),
  },
  {
    field: 'space-above',
    type: 'number',
    section: 'message',
    needs: ['move'],
    read: (el, unit) => {
      const edge = message(el, unit);
      return edge ? (edge.room ?? 0) : undefined;
    },
    isSet: el => (el as DiagramEdge).room !== undefined,
    command: 'moveMessage',
    args: (value, el, unit) => ({
      id: el.id,
      rooms: roomsKeepingRest(unit.doc, el.id, numberOr(value)),
    }),
  },
  {
    // Only a message to its own lifeline has a loop.
    field: 'loopSide',
    type: 'choice',
    section: 'message',
    choices: ['loopRight', 'loopLeft'],
    read: (el, unit) => {
      const edge = message(el, unit);
      return edge && edge.from === edge.to
        ? edge.loopSide === 'left'
          ? 'loopLeft'
          : 'loopRight'
        : undefined;
    },
    command: 'patch',
    args: (value, el) => ({
      id: el.id,
      set: { loopSide: value === 'loopLeft' ? 'left' : null },
    }),
  },
];

/** The sequence kind's inspector rows: a lifeline's, then a message's. */
export const SEQUENCE_PANEL: readonly KindPanelRow[] = [
  ...LIFELINE_ROWS,
  ...MESSAGE_ROWS,
];

/** The words of the rows, by key. */
export const SEQUENCE_PANEL_WORDS: Readonly<Record<string, string>> = {
  place: 'Position and size',
  'header-size': 'Header size',
  'reset-header-size': 'Reset header size',
  'reset-tail': 'Reset tail length',
  'space-before': 'Space before',
  'reset-space-before': 'Reset space before',
  'header-drop': 'Header drop',
  'reset-header-drop': 'Reset header drop',
  message: 'Message',
  messageType: 'Message',
  sync: 'Call',
  async: 'Async',
  return: 'Reply',
  'space-above': 'Space above',
  'reset-space-above': 'Reset space above',
  loopSide: 'Loop side',
  loopRight: 'Right',
  loopLeft: 'Left',
};
