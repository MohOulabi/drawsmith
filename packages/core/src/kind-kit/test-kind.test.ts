/* `testKind` over the timeline the kind tests use: every answer it gives
   is the one an editor would get, and the standard checks pass on a kind
   that is right and name what is wrong in one that is not. */

import { describe, expect, it } from 'vitest';
import { defineKind } from '../kinds/kind';
import { mindMap } from '../kinds/own/mind-map';
import { sequence } from '../kinds/own/sequence';
import {
  EDITED_TIMELINE,
  EVENT_GAP,
  timelineDoc,
} from '../kinds/test-timeline';
import type { DiagramDoc } from '../model';
import { testKind } from './test';

const DOC = timelineDoc();

describe('testKind', () => {
  it('lays the document out by the kind’s own layout', () => {
    const t = testKind(EDITED_TIMELINE, { doc: DOC });
    expect(t.problems()).toEqual([]);
    expect([...t.drawn().boxes]).toEqual([
      ['founded', { x: 0, y: 0, w: 120, h: 40 }],
      ['launch', { x: EVENT_GAP, y: 0, w: 120, h: 40 }],
      ['today', { x: 2 * EVENT_GAP, y: 0, w: 120, h: 40 }],
    ]);
  });

  it('says where a drag would land, and what the drop leaves', () => {
    const t = testKind(EDITED_TIMELINE, { doc: DOC });
    const past = { x: 2 * EVENT_GAP + 160, y: 20 };
    expect(t.land('event', past, ['founded'])).toMatchObject({
      run: { command: 'moveEvent', args: { id: 'founded', index: 2 } },
      word: 'After Today',
    });
    const after = t.drop('event', past, ['founded']);
    expect(after.doc.nodes.map(n => n.id)).toEqual([
      'launch',
      'today',
      'founded',
    ]);
    // The test it came from is as it was.
    expect(t.doc).toBe(DOC);
  });

  it('steps a move by key and runs a key of the kind', () => {
    const t = testKind(EDITED_TIMELINE, { doc: DOC, selection: ['launch'] });
    expect(t.step('event', 'right')).toMatchObject({
      run: { command: 'moveEvent', args: { id: 'launch', index: 2 } },
    });
    const added = t.key('Enter');
    expect(added.doc.nodes.map(n => n.label)).toEqual([
      'Founded',
      'Launch',
      'Event',
      'Today',
    ]);
    expect(added.selection).toHaveLength(1);
    expect(() => t.key('Mod+Q')).toThrow(/no key Mod\+Q/);
  });

  it('asks the kind’s other answers as an editor does', () => {
    const t = testKind(EDITED_TIMELINE, { doc: DOC });
    expect(t.add({ shape: 'round' }, { x: 150, y: 20 })).toMatchObject({
      run: { command: 'addEvent', args: { index: 1 } },
    });
    expect(t.add({ shape: 'note' }, { x: 150, y: 20 })).toEqual({
      word: 'A note belongs on an event.',
    });
    expect(t.connect('founded', { x: EVENT_GAP + 60, y: 20 })).toEqual({
      into: 'launch',
      word: 'A timeline joins its own events.',
    });
    expect(t.order()).toEqual(['founded', 'launch', 'today', 'e1', 'e2']);
    expect(t.handles('today').map(h => h.name)).toEqual(['addEvent']);
    expect(t.handles('launch')).toEqual([]);
    expect(t.describe()).toEqual(['It runs from Founded to Today.']);
    expect(t.roundTrip()?.again).toBe(t.roundTrip()?.text);
  });

  it('keeps a note with its event and reports one that lacks it', () => {
    const doc = {
      ...DOC,
      nodes: [
        ...DOC.nodes,
        { id: 'note', label: 'Why', meta: { about: 'gone' } },
      ],
    };
    expect(testKind(EDITED_TIMELINE, { doc }).unmet()).toEqual(['note']);
  });

  it('passes its standard checks', () => {
    const checks = testKind(EDITED_TIMELINE, { doc: DOC }).checks();
    expect(checks.every(c => c.ok)).toBe(true);
    expect(checks.map(c => c.name)).toContain('its text reads back the same');
  });

  it('stops at a kind an editor could not take', () => {
    const broken = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      keys: { 'Mod+B': 'noSuchCommand' },
    });
    expect(() => testKind(broken, { doc: DOC }).checks()).toThrow(
      /failed 1 of 3 checks:\n- the kind has no problems: keys\["Mod\+B"\]: no command is named noSuchCommand/
    );
  });

  it('names every check a broken kind fails', () => {
    const broken = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      layout: {
        run: async doc => ({ doc }),
        runNow: doc => ({
          doc: { ...doc, nodes: doc.nodes.map(n => ({ ...n, x: 0, y: 0 })) },
        }),
      },
      handles: (_ctx, thing) => [
        {
          name: 'unnamed',
          at: { x: thing.box.x, y: thing.box.y },
          run: 'addAfter',
        },
      ],
    });
    let message = '';
    try {
      testKind(broken, { doc: DOC }).checks();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/^custom:timeline failed \d+ of \d+ checks/);
    expect(message).toContain('no two nodes stand on each other');
    expect(message).toContain('has no word under unnamed');
  });
});

describe('testKind on the library’s own kinds', () => {
  it('checks the mind map at places given by hand', () => {
    const doc = {
      version: 1 as const,
      kind: 'mindmap' as const,
      nodes: [
        { id: 'root', label: 'Plan' },
        { id: 'a', label: 'Build' },
        { id: 'b', label: 'Ship' },
      ],
      edges: [
        { id: 'e1', from: 'root', to: 'a' },
        { id: 'e2', from: 'root', to: 'b' },
      ],
    };
    const t = testKind(mindMap, {
      doc,
      selection: ['a'],
      boxes: {
        root: { x: 0, y: 40, w: 100, h: 40 },
        a: { x: 200, y: 0, w: 80, h: 30 },
        b: { x: 200, y: 90, w: 80, h: 30 },
      },
    });
    expect(t.walk('a', 'left')).toBe('root');
    expect(t.key('Tab').doc.nodes).toHaveLength(4);
    expect(t.checks().every(c => c.ok)).toBe(true);
  });

  it('checks the sequence diagram at places given by hand', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'a', label: 'Ann', shape: 'lifeline' },
        { id: 'b', label: 'Bo', shape: 'lifeline' },
      ],
      edges: [
        { id: 'm1', from: 'a', to: 'b', label: 'Hello' },
        { id: 'm2', from: 'b', to: 'a', label: 'Hi', dash: true },
      ],
    };
    const t = testKind(sequence, {
      doc,
      boxes: {
        a: { x: 0, y: 0, w: 100, h: 200 },
        b: { x: 200, y: 0, w: 100, h: 200 },
      },
      lines: {
        m1: [
          { x: 50, y: 80 },
          { x: 250, y: 80 },
        ],
        m2: [
          { x: 250, y: 130 },
          { x: 50, y: 130 },
        ],
      },
    });
    expect(t.checks().every(c => c.ok)).toBe(true);
  });
});
