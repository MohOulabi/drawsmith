/* The sequence kind's inspector rows: which a lifeline and a message
   show, what each reads from the document and the drawing, and the
   built-in command each writes with, a reset included. */

import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramEdge, DiagramNode } from '../../model/types';
import { kindCommandProblems, kindUnitOf } from '../../parts/commands';
import type { KindPanelRow } from '../kind';
import type { KindDrawn } from '../moves';
import { sequence } from './sequence';
import { roomsKeepingRest } from './sequence-panel';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline', w: 140, drop: 20 },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', label: 'order', variant: 'message' },
    {
      id: 'm1',
      from: 'b',
      to: 'b',
      label: 'check',
      variant: 'message',
      room: 30,
      loopSide: 'left',
    },
    {
      id: 'm2',
      from: 'b',
      to: 'a',
      label: 'done',
      variant: 'message',
      messageType: 'return',
    },
  ],
};

/** Two headers 200 apart with a tail of 300, and the messages' lines. */
const GEOMETRY = {
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, stem: 300 },
    { id: 'b', x: 200, y: 20, w: 140, h: 40, stem: 280 },
  ],
  edges: [
    {
      id: 'm0',
      points: [
        { x: 50, y: 100 },
        { x: 270, y: 100 },
      ],
    },
    {
      id: 'm1',
      points: [
        { x: 270, y: 160 },
        { x: 240, y: 160 },
        { x: 240, y: 180 },
        { x: 270, y: 180 },
      ],
    },
    {
      id: 'm2',
      points: [
        { x: 270, y: 220 },
        { x: 50, y: 220 },
      ],
    },
  ],
};

/** The unit `id` lies in, with the drawing. */
function unitOf(id: string, doc = DOC): KindDrawn {
  const found = kindUnitOf(doc, [sequence], [id], GEOMETRY);
  if (!found) throw new Error(`no unit for ${id}`);
  return found.unit;
}

/** The rows that are about `id`, by field, with what each reads. */
function shown(id: string): Record<string, unknown> {
  const unit = unitOf(id);
  const el = (unit.node(id) ?? unit.edge(id)) as DiagramNode | DiagramEdge;
  const out: Record<string, unknown> = {};
  for (const row of sequence.panel ?? []) {
    const value = row.read(el, unit);
    if (value !== undefined) out[row.field] = value;
  }
  return out;
}

function row(field: string): KindPanelRow {
  const found = sequence.panel?.find(r => r.field === field);
  if (!found) throw new Error(`no row ${field}`);
  return found;
}

describe('the sequence kind’s inspector rows', () => {
  it('can be used, and name built-in commands', () => {
    expect(kindCommandProblems(sequence)).toEqual([]);
    expect(sequence.panel?.map(r => [r.field, r.section, r.command])).toEqual([
      ['header-size', 'place', 'patch'],
      ['tail', 'place', 'resize'],
      ['space-before', 'place', 'moveLifeline'],
      ['header-drop', 'place', 'moveLifeline'],
      ['messageType', 'message', 'patch'],
      ['space-above', 'message', 'moveMessage'],
      ['loopSide', 'message', 'patch'],
    ]);
  });

  it('show a lifeline its size, tail and spacing, as set or as drawn', () => {
    // The first lifeline has no space before it.
    expect(shown('a')).toEqual({
      'header-size': { w: 100, h: 40 },
      tail: 300,
      'header-drop': 0,
    });
    expect(shown('b')).toEqual({
      'header-size': { w: 140, h: 40 },
      tail: 280,
      'space-before': 0,
      'header-drop': 20,
    });
    const unit = unitOf('b');
    const b = unit.node('b') as DiagramNode;
    expect(row('header-size').isSet?.(b, unit)).toBe(true);
    expect(row('tail').isSet?.(b, unit)).toBe(false);
    expect(row('header-drop').isSet?.(b, unit)).toBe(true);
  });

  it('show nothing of a lifeline not drawn yet', () => {
    const found = kindUnitOf(DOC, [sequence], ['a']);
    const unit = found?.unit as KindDrawn;
    const a = unit.node('a') as DiagramNode;
    expect(row('header-size').read(a, unit)).toBeUndefined();
    expect(row('tail').read(a, unit)).toBeUndefined();
  });

  it('show a message its kind and space, and a loop its side', () => {
    expect(shown('m0')).toEqual({ messageType: 'sync', 'space-above': 0 });
    expect(shown('m1')).toEqual({
      messageType: 'sync',
      'space-above': 30,
      loopSide: 'loopLeft',
    });
    expect(shown('m2')).toEqual({ messageType: 'return', 'space-above': 0 });
  });

  it('write through the built-in commands, and reset with null', () => {
    const unit = unitOf('b');
    const b = unit.node('b') as DiagramNode;
    const size = row('header-size');
    expect(size.args?.({ w: 180.4, h: 0 }, b, unit)).toEqual({
      id: 'b',
      set: { w: 180, h: 1 },
    });
    expect(size.args?.(null, b, unit)).toEqual({
      id: 'b',
      set: { w: null, h: null },
    });
    // A tail typed shorter than the last thing on it stops there.
    const tail = row('tail').args?.(1, b, unit) as { stem: number };
    expect(tail.stem).toBeGreaterThanOrEqual(220 - 60);
    expect(row('tail').args?.(null, b, unit)).toEqual({ id: 'b', stem: null });
    expect(row('header-drop').args?.(null, b, unit)).toEqual({
      id: 'b',
      drop: null,
    });
    // A header may stand above the top row.
    expect(row('header-drop').min).toBeUndefined();
    expect(row('header-drop').args?.(-30, b, unit)).toEqual({
      id: 'b',
      drop: -30,
    });
    expect(row('space-before').args?.(40, b, unit)).toEqual({
      id: 'b',
      rooms: { b: 40 },
    });
    const m = unitOf('m1');
    const m1 = m.edge('m1') as DiagramEdge;
    expect(row('messageType').args?.('sync', m1, m)).toEqual({
      id: 'm1',
      set: { messageType: null },
    });
    expect(row('loopSide').args?.('loopRight', m1, m)).toEqual({
      id: 'm1',
      set: { loopSide: null },
    });
    expect(row('loopSide').args?.('loopLeft', m1, m)).toEqual({
      id: 'm1',
      set: { loopSide: 'left' },
    });
  });

  it('give room to one part and take it back from the next', () => {
    expect(roomsKeepingRest(DOC, 'm0', 10)).toEqual({ m0: 10, m1: 20 });
    expect(roomsKeepingRest(DOC, 'm1', null)).toEqual({ m1: null, m2: 30 });
    expect(roomsKeepingRest(DOC, 'm2', 5)).toEqual({ m2: 5 });
    expect(roomsKeepingRest(DOC, 'a', 12)).toEqual({ a: 12, b: -12 });
  });
});
