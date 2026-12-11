// @vitest-environment happy-dom
/* A kind's own moves in the editing session: a press on one of its things
   starts the move that is for it, the kind's answer is drawn while the
   pointer is held, and the drop, the arrow keys and what is said all come
   from that answer. */

import {
  type DiagramDoc,
  defineKind,
  type ShapeDefinition,
} from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import {
  EDITED_TIMELINE,
  EVENT_GAP,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { DEFAULT_LABELS } from '../labels';
import { drawOverlays } from '../overlay/draw';
import { CONNECT_TOOL } from './gestures/connect';
import type { Overlay } from './overlay';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();
const KINDS = [EDITED_TIMELINE];

const order = (d: DiagramDoc) => d.nodes.map(n => n.id);
const lines = (d: DiagramDoc) => d.edges.map(e => `${e.from}>${e.to}`).sort();
/** The middle of an event as first drawn, by its turn. */
const mid = (turn: number) => ({ x: turn * EVENT_GAP + 60, y: 20 });

/** A timeline whose second event is a milestone. */
function withMilestone(): DiagramDoc {
  const doc = timelineDoc();
  return {
    ...doc,
    nodes: doc.nodes.map(n =>
      n.id === 'launch' ? { ...n, shape: 'diamond' as const } : n
    ),
  };
}

/** A timeline held by a group beside a box on a free canvas. */
function canvas(): DiagramDoc {
  const events = timelineDoc();
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 300, w: 100, h: 40 },
      ...events.nodes.map(n => ({ ...n, group: 'line' })),
    ],
    edges: events.edges,
    groups: [{ id: 'line', frame: false, layout: { name: 'custom:timeline' } }],
  };
}

/** `overlay` as the overlay drawn with no framework writes it. */
function drawn(overlay: Overlay): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const stop = drawOverlays(
    { getOverlay: () => overlay, subscribe: () => () => {} },
    svg
  );
  const copy = svg.cloneNode(true) as SVGSVGElement;
  stop();
  return copy;
}

/** The ends of the line drawn with `className`. */
function lineOf(svg: SVGSVGElement, className: string) {
  const line = svg.querySelector(`line.${className}`);
  if (!line) throw new Error(`no ${className} drawn`);
  const n = (name: string) => Number(line.getAttribute(name));
  return { from: { x: n('x1'), y: n('y1') }, to: { x: n('x2'), y: n('y2') } };
}

function boxOf(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

describe("a kind's move by pointer", () => {
  it('shows the gap and lands there as one undo step', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    s.drag(editor, mid(0), { x: 350, y: 30 }, { release: false });
    const held = editor.getOverlay();
    // Between Launch and Today, as they stood at the press.
    expect(held.insert).toEqual({
      from: { x: 360, y: -10 },
      to: { x: 360, y: 50 },
    });
    expect(held.hint?.text).toBe('After Launch');
    expect(held.ghost?.box).toMatchObject({ x: 290, y: 10 });
    expect(held.dragging).toBe(true);
    // The overlay's own looks draw the line in the gap and its words.
    const svg = drawn(held);
    expect(lineOf(svg, 'drawsmith-insert')).toEqual(held.insert);
    expect(svg.textContent).toContain('After Launch');
    // Nothing runs before the drop.
    expect(order(store.getState().doc)).toEqual(['founded', 'launch', 'today']);
    s.pointer(editor, window, 'pointerup', { x: 350, y: 30 });
    const doc = store.getState().doc;
    expect(order(doc)).toEqual(['launch', 'founded', 'today']);
    expect(lines(doc)).toEqual(['founded>today', 'launch>founded']);
    expect(editor.getAnnouncement()).toBe('After Launch');
    expect(editor.getOverlay().insert).toBeNull();
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
    expect(store.getState().canUndo).toBe(false);
  });

  it('changes nothing where the thing already stands, and on Escape', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    // Still nearest its own gap.
    s.drag(editor, mid(0), { x: 100, y: 20 });
    expect(store.getState().doc).toEqual(timelineDoc());
    s.drag(editor, mid(0), { x: 350, y: 30 }, { release: false });
    expect(editor.getOverlay().insert).not.toBeNull();
    s.key('Escape');
    expect(editor.getOverlay().insert).toBeNull();
    s.pointer(editor, window, 'pointerup', { x: 350, y: 30 });
    expect(store.getState().doc).toEqual(timelineDoc());
    expect(store.getState().canUndo).toBe(false);
  });

  it('selects on a click, as a press on any node does', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    s.pointer(editor, s.svg(), 'pointerdown', mid(1));
    s.pointer(editor, window, 'pointerup', mid(1));
    expect(store.getState().selection).toEqual(['launch']);
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('moves a thing of a unit held by a group', async () => {
    const { store, editor } = await s.open(canvas(), { kinds: KINDS });
    const from = boxOf(editor, 'founded');
    const launch = boxOf(editor, 'launch');
    const today = boxOf(editor, 'today');
    const to = {
      x: (launch.x + launch.w / 2 + today.x + today.w / 2) / 2 + 4,
      y: from.y + 20,
    };
    s.drag(editor, { x: from.x + 60, y: from.y + 20 }, to);
    expect(order(store.getState().doc)).toEqual([
      'a',
      'launch',
      'founded',
      'today',
    ]);
    store.undo();
    expect(order(store.getState().doc)).toEqual(order(canvas()));
    expect(lines(store.getState().doc)).toEqual(lines(canvas()));
  });

  it('moves a selected thing under a finger', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['founded']);
    const finger = { pointerType: 'touch' };
    s.drag(editor, mid(0), { x: 570, y: 20 }, { init: finger });
    expect(order(store.getState().doc)).toEqual(['launch', 'today', 'founded']);
  });

  it('leaves a locked thing where it is and says so', async () => {
    const doc = timelineDoc();
    const locked = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'founded' ? { ...n, locked: true } : n
      ),
    };
    const { store, editor } = await s.open(locked, { kinds: KINDS });
    s.drag(editor, mid(0), { x: 350, y: 30 }, { release: false });
    expect(editor.getOverlay().insert).toBeNull();
    s.pointer(editor, window, 'pointerup', { x: 350, y: 30 });
    expect(store.getState().doc).toEqual(locked);
    expect(editor.getAnnouncement()).toBe(DEFAULT_LABELS.moveLocked);
  });

  it('does nothing in a read-only editor', async () => {
    const { store, editor } = await s.open(timelineDoc(), {
      kinds: KINDS,
      readOnly: true,
    });
    s.drag(editor, mid(0), { x: 350, y: 30 });
    expect(store.getState().doc).toEqual(timelineDoc());
  });
});

describe("a kind's live move", () => {
  const shift = (d: DiagramDoc) =>
    d.nodes.find(n => n.id === 'launch')?.meta?.shift;

  it('runs each frame as it goes, all one undo step', async () => {
    const { store, editor } = await s.open(withMilestone(), { kinds: KINDS });
    const at = mid(1);
    s.drag(editor, at, { x: at.x + 20, y: at.y }, { release: false });
    // The document follows while the press is held.
    expect(shift(store.getState().doc)).toBe(20);
    expect(editor.getOverlay().hint?.text).toBe('Off its place by 20');
    expect(editor.getOverlay().ghost).toBeNull();
    s.pointer(editor, window, 'pointermove', { x: at.x + 30, y: at.y });
    s.runFrames();
    expect(shift(store.getState().doc)).toBe(30);
    s.pointer(editor, window, 'pointerup', { x: at.x + 30, y: at.y });
    expect(shift(store.getState().doc)).toBe(30);
    expect(editor.getAnnouncement()).toBe('Off its place by 30');
    store.undo();
    expect(store.getState().doc).toEqual(withMilestone());
    expect(store.getState().canUndo).toBe(false);
  });

  it('stops where the kind says, with the words for why', async () => {
    const { store, editor } = await s.open(withMilestone(), { kinds: KINDS });
    const at = mid(1);
    s.drag(editor, at, { x: at.x + 100, y: at.y }, { release: false });
    expect(shift(store.getState().doc)).toBe(40);
    const held = editor.getOverlay();
    const reach = editor.getFeel().move.stop;
    expect(held.stop).toEqual({
      from: { x: at.x + 40, y: at.y - reach },
      to: { x: at.x + 40, y: at.y + reach },
    });
    expect(held.hint).toMatchObject({
      x: at.x + 40,
      y: at.y,
      text: 'Stops at Today',
    });
    // The overlay's own looks draw the bar and its words.
    const svg = drawn(held);
    expect(lineOf(svg, 'drawsmith-stop')).toEqual(held.stop);
    expect(svg.textContent).toContain('Stops at Today');
    s.pointer(editor, window, 'pointerup', { x: at.x + 100, y: at.y });
    expect(editor.getAnnouncement()).toBe('Stops at Today');
    expect(editor.getOverlay().stop).toBeNull();
  });

  it('is pulled by a place within reach, and not while Ctrl is held', async () => {
    const { store, editor } = await s.open(withMilestone(), { kinds: KINDS });
    const at = mid(1);
    s.drag(editor, at, { x: at.x + 20, y: at.y });
    expect(shift(store.getState().doc)).toBe(20);
    await vi.waitFor(() => {
      s.runFrames();
      expect(boxOf(editor, 'launch').x).toBe(EVENT_GAP + 20);
    });
    // Back to within reach of its own place: it takes it, with a guide.
    const from = { x: at.x + 20, y: at.y };
    s.drag(editor, from, { x: at.x + 3, y: at.y }, { release: false });
    expect(shift(store.getState().doc)).toBeUndefined();
    expect(editor.getOverlay().guides).toHaveLength(1);
    expect(editor.getOverlay().guides[0]).toMatchObject({
      type: 'align',
      axis: 'x',
      at: at.x,
    });
    s.key('Escape');
    s.pointer(editor, window, 'pointerup', { x: at.x + 3, y: at.y });
    expect(shift(store.getState().doc)).toBe(20);
    s.drag(editor, from, { x: at.x + 3, y: at.y }, { mod: true });
    expect(shift(store.getState().doc)).toBe(3);
  });

  it('is taken back whole by Escape', async () => {
    const { store, editor } = await s.open(withMilestone(), { kinds: KINDS });
    const at = mid(1);
    s.drag(editor, at, { x: at.x + 25, y: at.y }, { release: false });
    expect(shift(store.getState().doc)).toBe(25);
    s.key('Escape');
    expect(store.getState().doc).toEqual(withMilestone());
    s.pointer(editor, window, 'pointerup', { x: at.x + 25, y: at.y });
    expect(store.getState().doc).toEqual(withMilestone());
    expect(store.getState().canUndo).toBe(false);
  });

  it('draws the moved thing where the kind lays it out', async () => {
    const { editor } = await s.open(withMilestone(), { kinds: KINDS });
    const at = mid(1);
    s.drag(editor, at, { x: at.x + 20, y: at.y });
    await vi.waitFor(() => {
      s.runFrames();
      expect(boxOf(editor, 'launch').x).toBe(EVENT_GAP + 20);
    });
  });
});

describe("a kind's move by key", () => {
  it('gives an arrow key the same move, one undo step a press', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['founded']);
    s.key('ArrowRight');
    expect(order(store.getState().doc)).toEqual(['launch', 'founded', 'today']);
    expect(editor.getAnnouncement()).toBe('After Launch');
    s.key('ArrowRight');
    expect(order(store.getState().doc)).toEqual(['launch', 'today', 'founded']);
    // Past the end there is no landing: nothing changes.
    s.key('ArrowRight');
    expect(order(store.getState().doc)).toEqual(['launch', 'today', 'founded']);
    store.undo();
    expect(order(store.getState().doc)).toEqual(['launch', 'founded', 'today']);
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('steps a slide along its axis, and with Shift to its next stop', async () => {
    const { store, editor } = await s.open(withMilestone(), { kinds: KINDS });
    const shift = () =>
      store.getState().doc.nodes.find(n => n.id === 'launch')?.meta?.shift;
    store.select(['launch']);
    s.key('ArrowRight');
    expect(shift()).toBe(10);
    s.key('ArrowRight', { shiftKey: true });
    expect(shift()).toBe(40);
    expect(editor.getAnnouncement()).toBe('Stops at Today');
    s.key('ArrowLeft', { shiftKey: true });
    expect(shift()).toBeUndefined();
    // Across the axis the slide has no step.
    s.key('ArrowDown');
    expect(shift()).toBeUndefined();
  });

  it('leaves the arrows alone outside the kind', async () => {
    const { store } = await s.open(canvas(), { kinds: KINDS });
    store.select(['a']);
    s.key('ArrowRight');
    expect(store.getState().doc.nodes[0]).toMatchObject({ x: 1 });
  });
});

describe('a line drawn in a kind that says what connecting does', () => {
  it('shows what it would land on and says why nothing is joined', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    editor.setTool(CONNECT_TOOL);
    s.drag(editor, mid(0), mid(1), { release: false });
    const held = editor.getOverlay();
    expect(held.drop).toMatchObject({ type: 'node', id: 'launch' });
    expect(held.hint?.text).toBe('A timeline joins its own events.');
    expect(held.connect?.preview).toEqual([mid(0), mid(1)]);
    s.pointer(editor, window, 'pointerup', mid(1));
    expect(store.getState().doc).toEqual(timelineDoc());
    expect(store.getState().canUndo).toBe(false);
    expect(editor.getAnnouncement()).toBe('A timeline joins its own events.');
  });

  it('connects nothing over empty canvas', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    editor.setTool(CONNECT_TOOL);
    s.drag(editor, mid(0), { x: 60, y: 200 });
    expect(store.getState().doc).toEqual(timelineDoc());
  });
});

describe('a node added to a kind that says where it lands', () => {
  it('shows the gap while it is aimed and lands there', async () => {
    const { store, editor } = await s.open(canvas(), { kinds: KINDS });
    const launch = boxOf(editor, 'launch');
    const today = boxOf(editor, 'today');
    const at = {
      x: (launch.x + today.x) / 2 + 70,
      y: launch.y + 20,
    };
    editor.place.arm({ shape: 'round', label: 'Beta' });
    s.pointer(editor, s.svg(), 'pointermove', at);
    s.runFrames();
    const aimed = editor.getOverlay();
    expect(aimed.insert?.from.x).toBe((launch.x + 60 + today.x + 60) / 2);
    expect(aimed.hint?.text).toBe('After Launch');
    s.pointer(editor, s.svg(), 'pointerdown', at);
    s.pointer(editor, window, 'pointerup', at);
    const doc = store.getState().doc;
    expect(doc.nodes.map(n => n.label)).toEqual([
      'A',
      'Founded',
      'Launch',
      'Beta',
      'Today',
    ]);
    const added = doc.nodes[3]?.id as string;
    expect(doc.nodes[3]).toMatchObject({ group: 'line', shape: 'round' });
    expect(lines(doc)).toEqual(
      [`founded>launch`, `launch>${added}`, `${added}>today`].sort()
    );
    expect(store.getState().selection).toEqual([added]);
    store.undo();
    expect(order(store.getState().doc)).toEqual(order(canvas()));
  });

  it('adds nothing where the landing runs nothing, and says why', async () => {
    const { store, editor } = await s.open(canvas(), { kinds: KINDS });
    const launch = boxOf(editor, 'launch');
    const at = { x: launch.x + 150, y: launch.y + 20 };
    editor.place.arm({ shape: 'note', label: 'Why' });
    s.pointer(editor, s.svg(), 'pointermove', at);
    s.runFrames();
    expect(editor.getOverlay().hint?.text).toBe('A note belongs on an event.');
    expect(editor.getOverlay().insert).toBeNull();
    s.pointer(editor, s.svg(), 'pointerdown', at);
    s.pointer(editor, window, 'pointerup', at);
    expect(store.getState().doc.nodes).toHaveLength(4);
    expect(editor.getAnnouncement()).toBe('A note belongs on an event.');
  });
});

describe('a press on a named part of a shape', () => {
  /** A name box with a line down from it, named `stem`: the outline is
   *  the box alone. */
  const PIN: ShapeDefinition = {
    name: 'custom:pin',
    size: { w: 100, h: 40 },
    outline: w => `M0 0H${w}V40H0Z`,
    parts: (w, h) => [
      { type: 'line', x1: w / 2, y1: 40, x2: w / 2, y2: h, name: 'stem' },
    ],
  };
  const PINS = defineKind({
    name: 'custom:pins',
    shapes: [PIN],
    words: { pulled: 'Pulled from the stem' },
    editing: {
      moves: {
        pull: {
          grip: 'stem',
          land: ctx => ({
            run: {
              command: 'patch',
              args: { id: 'p', set: { label: 'Pulled' } },
            },
            word: ctx.words.pulled ?? '',
          }),
        },
      },
    },
  });
  const doc: DiagramDoc = {
    version: 1,
    kind: 'custom:pins',
    nodes: [
      {
        id: 'p',
        label: 'Pin',
        shape: 'custom:pin',
        x: 0,
        y: 0,
        w: 100,
        h: 200,
      },
    ],
    edges: [],
  };

  it('starts the move whose grip is its name', async () => {
    const { store, editor } = await s.open(doc, { kinds: [PINS] });
    s.drag(editor, { x: 50, y: 150 }, { x: 200, y: 150 }, { release: false });
    expect(editor.getOverlay().hint?.text).toBe('Pulled from the stem');
    s.pointer(editor, window, 'pointerup', { x: 200, y: 150 });
    expect(store.getState().doc.nodes[0]?.label).toBe('Pulled');
    expect(editor.getAnnouncement()).toBe('Pulled from the stem');
  });

  it('leaves a press on the body to the body', async () => {
    const { store, editor } = await s.open(doc, { kinds: [PINS] });
    s.drag(editor, { x: 50, y: 20 }, { x: 200, y: 20 });
    expect(store.getState().doc.nodes[0]).toMatchObject({
      label: 'Pin',
      x: 150,
    });
  });
});

describe("a kind's drag ghost", () => {
  it('is drawn mirrored as a flipped node is drawn', async () => {
    // The timeline left to place its events by hand, so a flip is drawn.
    const byHand = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      editing: { byPosition: true },
    });
    const doc = timelineDoc();
    const placed: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map((n, i) => ({
        ...n,
        shape: 'delay' as const,
        x: i * EVENT_GAP,
        y: 0,
        ...(n.id === 'founded' ? { flipX: true } : {}),
      })),
    };
    const { editor } = await s.open(placed, { kinds: [byHand] });
    const ghostAt = (turn: number) => {
      s.drag(editor, mid(turn), { x: 350, y: 30 }, { release: false });
      const d = editor.getOverlay().ghost?.d;
      s.key('Escape');
      s.pointer(editor, window, 'pointerup', { x: 350, y: 30 });
      return d;
    };
    const flipped = ghostAt(0);
    const upright = ghostAt(1);
    expect(flipped).toBeDefined();
    expect(upright).toBeDefined();
    // The delay's round side is on its right; mirrored, on its left: the
    // ghost starts its outline from the other side of the box.
    expect(flipped).not.toBe(upright);
    const firstX = (d: string | undefined) =>
      Number(/-?[0-9.]+/.exec(d ?? '')?.[0]);
    expect(firstX(flipped)).toBeCloseTo(120 - firstX(upright), 3);
  });
});
