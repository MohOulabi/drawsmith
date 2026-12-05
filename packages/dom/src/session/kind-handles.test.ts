// @vitest-environment happy-dom
/* The handles a kind shows by its things: worked out for what is
   selected and what the pointer is over, pressed by a click, a tap and a
   key, a grip starting the move it names, and gone with their overlay
   off. */

import type { DiagramDoc } from '@drawsmith/core';
import { defineKind } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import {
  EDITED_TIMELINE,
  EVENT_GAP,
  HANDLE_OFF,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { DEFAULT_LABELS } from '../labels';
import { drawOverlays } from '../overlay/draw';
import type { KindHandleMark, Overlay } from './overlay';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();
const KINDS = [EDITED_TIMELINE];

const order = (d: DiagramDoc) => d.nodes.map(n => n.id);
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

function handle(editor: EditorSession, name: string): KindHandleMark {
  const h = editor.getOverlay().kindHandles.find(m => m.name === name);
  if (!h) throw new Error(`no handle ${name}`);
  return h;
}

function click(editor: EditorSession, at: { x: number; y: number }, init = {}) {
  s.pointer(editor, s.svg(), 'pointerdown', at, init);
  s.pointer(editor, window, 'pointerup', at, init);
  s.runFrames();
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

describe("a kind's handles", () => {
  it('are shown by a selected thing, where the kind puts them', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    expect(editor.getOverlay().kindHandles).toEqual([]);
    store.select(['launch']);
    s.runFrames();
    // Only the last event has the plus.
    expect(editor.getOverlay().kindHandles).toEqual([]);
    store.select(['today']);
    s.runFrames();
    const zoom = editor.getOverlay().zoom;
    expect(editor.getOverlay().kindHandles).toEqual([
      {
        id: 'today',
        name: 'addEvent',
        x: 2 * EVENT_GAP + 120 + HANDLE_OFF / zoom,
        y: 20,
        glyph: 'plus',
        type: 'run',
        word: 'Add event',
        focused: false,
      },
    ]);
  });

  it('are the same list while nothing about them changes', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    const first = editor.getOverlay().kindHandles;
    s.pointer(editor, window, 'pointermove', { x: 900, y: 700 });
    s.runFrames();
    expect(editor.getOverlay().kindHandles).toBe(first);
  });

  it('are shown by the thing under the pointer when the kind says so', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    s.pointer(editor, s.svg(), 'pointermove', mid(2));
    s.runFrames();
    const plus = handle(editor, 'addEvent');
    expect(plus.id).toBe('today');
    // Still shown with the pointer on the handle itself, and named.
    s.pointer(editor, s.svg(), 'pointermove', plus);
    s.runFrames();
    expect(handle(editor, 'addEvent').id).toBe('today');
    expect(editor.getOverlay().pointed).toEqual({
      target: { kind: 'kindHandle', id: 'today', name: 'addEvent' },
      pressed: false,
    });
    expect(editor.getOverlay().hint?.text).toBe('Add event');
    // A press there selects the thing and adds after it.
    click(editor, plus);
    expect(order(store.getState().doc)).toHaveLength(4);
    s.pointer(editor, s.svg(), 'pointermove', { x: 100, y: 600 });
    s.runFrames();
    expect(editor.getOverlay().kindHandles.every(h => h.id !== 'today')).toBe(
      true
    );
  });

  it('run their command on a click, as one undo step', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    const plus = handle(editor, 'addEvent');
    s.pointer(editor, s.svg(), 'pointerdown', plus);
    s.runFrames();
    expect(editor.getOverlay().pointed?.pressed).toBe(true);
    // Nothing runs until it is let go.
    expect(order(store.getState().doc)).toHaveLength(3);
    s.pointer(editor, window, 'pointerup', plus);
    s.runFrames();
    const doc = store.getState().doc;
    expect(order(doc)).toHaveLength(4);
    const added = doc.nodes[3]?.id as string;
    expect(doc.edges.some(e => e.from === 'today' && e.to === added)).toBe(
      true
    );
    expect(store.getState().selection).toEqual([added]);
    await vi.waitFor(() => {
      s.runFrames();
      // The plus now stands by the new last event.
      expect(handle(editor, 'addEvent').id).toBe(added);
    });
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
    expect(store.getState().canUndo).toBe(false);
  });

  it('do nothing when the press is let go off them, or ended by Escape', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    const plus = handle(editor, 'addEvent');
    s.drag(editor, plus, { x: plus.x + 80, y: plus.y + 80 });
    expect(store.getState().doc).toEqual(timelineDoc());
    s.pointer(editor, s.svg(), 'pointerdown', plus);
    s.key('Escape');
    s.pointer(editor, window, 'pointerup', plus);
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('are found by a finger in a larger area', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    const plus = handle(editor, 'addEvent');
    const zoom = editor.getOverlay().zoom;
    // Past a mouse's reach (12 px), within a finger's (22 px).
    const near = { x: plus.x + 18 / zoom, y: plus.y };
    click(editor, near);
    expect(order(store.getState().doc)).toHaveLength(3);
    store.select(['today']);
    s.runFrames();
    click(editor, near, { pointerType: 'touch' });
    expect(order(store.getState().doc)).toHaveLength(4);
  });

  it('are reached by key, named aloud, and pressed with Enter or Space', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    // With nothing selected there is no handle to go to.
    expect(editor.perform({ type: 'nextHandle' })).toBe(false);
    store.select(['today']);
    s.runFrames();
    s.key('k', { altKey: true, code: 'KeyK' });
    s.runFrames();
    expect(handle(editor, 'addEvent').focused).toBe(true);
    expect(editor.getAnnouncement()).toBe('Add event');
    s.key('Enter');
    s.runFrames();
    expect(order(store.getState().doc)).toHaveLength(4);
    // The keys stay on the plus, now by the event just added.
    await vi.waitFor(() => {
      s.runFrames();
      const plus = handle(editor, 'addEvent');
      expect(plus.id).toBe(store.getState().selection[0]);
      expect(plus.focused).toBe(true);
    });
    s.key(' ');
    s.runFrames();
    expect(order(store.getState().doc)).toHaveLength(5);
    await vi.waitFor(() => {
      s.runFrames();
      expect(handle(editor, 'addEvent').focused).toBe(true);
    });
    // Escape goes back to the thing, which stays selected.
    const selected = store.getState().selection;
    s.key('Escape');
    s.runFrames();
    expect(handle(editor, 'addEvent').focused).toBe(false);
    expect(store.getState().selection).toEqual(selected);
    // And Enter is the kind's own key again: it adds an event after.
    s.key('Enter');
    expect(order(store.getState().doc)).toHaveLength(6);
  });

  it('start the move a grip names, and give it the arrow keys', async () => {
    const shift = (d: DiagramDoc) =>
      d.nodes.find(n => n.id === 'launch')?.meta?.shift;
    const { store, editor } = await s.open(withMilestone(), { kinds: KINDS });
    store.select(['launch']);
    s.runFrames();
    const grip = handle(editor, 'shiftMilestone');
    expect(grip).toMatchObject({
      id: 'launch',
      x: mid(1).x,
      type: 'grip',
      glyph: 'grip',
      word: 'Slide milestone',
    });
    s.drag(editor, grip, { x: grip.x + 20, y: grip.y }, { release: false });
    // The slide is live: the document follows while the grip is held.
    expect(shift(store.getState().doc)).toBe(20);
    expect(editor.getOverlay().pointed?.pressed).toBe(true);
    s.pointer(editor, window, 'pointerup', { x: grip.x + 20, y: grip.y });
    s.runFrames();
    expect(shift(store.getState().doc)).toBe(20);
    store.undo();
    expect(store.getState().doc).toEqual(withMilestone());
    // By key: onto the grip, then an arrow steps the slide.
    await vi.waitFor(() => {
      s.runFrames();
      expect(handle(editor, 'shiftMilestone')).toBeTruthy();
    });
    expect(editor.perform({ type: 'nextHandle' })).toBe(true);
    expect(editor.getAnnouncement()).toBe('Slide milestone');
    s.key('ArrowRight');
    expect(shift(store.getState().doc)).toBe(10);
    s.key('ArrowLeft');
    expect(shift(store.getState().doc)).toBeUndefined();
  });

  it('goes round the handles of the selection', async () => {
    // The last event as a milestone has both handles.
    const doc = timelineDoc();
    const both = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'today' ? { ...n, shape: 'diamond' as const } : n
      ),
    };
    const { store, editor } = await s.open(both, { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    const said: string[] = [];
    for (let i = 0; i < 3; i++) {
      editor.perform({ type: 'nextHandle' });
      said.push(editor.getAnnouncement());
    }
    expect(said).toEqual(['Add event', 'Slide milestone', 'Add event']);
  });

  it('take no press and are not worked out with their overlay off', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    const plus = handle(editor, 'addEvent');
    editor.setOverlays({ kindHandles: false });
    s.runFrames();
    expect(editor.getOverlay().kindHandles).toEqual([]);
    click(editor, plus);
    expect(store.getState().doc).toEqual(timelineDoc());
    expect(editor.perform({ type: 'nextHandle' })).toBe(false);
    editor.setOverlays({});
    store.select(['today']);
    s.runFrames();
    click(editor, handle(editor, 'addEvent'));
    expect(order(store.getState().doc)).toHaveLength(4);
  });

  it('are not shown in a read-only editor', async () => {
    const { store, editor } = await s.open(timelineDoc(), {
      kinds: KINDS,
      readOnly: true,
    });
    store.select(['today']);
    s.runFrames();
    expect(editor.getOverlay().kindHandles).toEqual([]);
  });

  it('leaves out a handle with no word to say, both things or neither', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      handles: (_ctx, thing) => [
        { name: 'unnamed', at: thing.box, run: 'addAfter' },
        { name: 'addEvent', at: thing.box, run: 'addAfter', grip: 'slide' },
        { name: 'moveEvent', at: thing.box },
        { name: 'addAfter', at: thing.box, run: 'addAfter' },
      ],
    });
    const { store, editor } = await s.open(timelineDoc(), { kinds: [kind] });
    store.select(['founded']);
    s.runFrames();
    expect(editor.getOverlay().kindHandles.map(h => h.name)).toEqual([
      'addAfter',
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('"unnamed"');
  });

  it('are named in the host’s words', async () => {
    const { store, editor } = await s.open(timelineDoc(), {
      kinds: KINDS,
      labels: {
        ...DEFAULT_LABELS,
        kinds: { 'custom:timeline': { words: { addEvent: 'Ajouter' } } },
      },
    });
    store.select(['today']);
    s.runFrames();
    expect(handle(editor, 'addEvent').word).toBe('Ajouter');
  });

  it('are drawn by the overlay drawn with no framework', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    editor.perform({ type: 'nextHandle' });
    s.runFrames();
    const svg = drawn(editor.getOverlay());
    const g = svg.querySelector(
      '.drawsmith-kind-handles .drawsmith-kind-handle'
    );
    expect(g?.getAttribute('data-drawsmith-overlay')).toBe('kindHandles');
    expect(g?.getAttribute('data-drawsmith-handle')).toBe('addEvent');
    expect(g?.getAttribute('data-drawsmith-state')).toBe('run focused');
    expect(g?.querySelectorAll('circle')).toHaveLength(2);
    expect(g?.querySelector('path')?.getAttribute('d')).toContain('H');
  });

  it('draw an arrow each way as one chevron, turned', async () => {
    const ARROWS = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      words: { up: 'Up', down: 'Down', left: 'Left', right: 'Right' },
      handles: (_ctx, thing) =>
        thing.selected
          ? (['up', 'down', 'left', 'right'] as const).map((glyph, i) => ({
              name: glyph,
              at: { x: thing.box.x + i * 40, y: thing.box.y - 40 },
              glyph,
              run: 'addAfter',
            }))
          : [],
    });
    const { store, editor } = await s.open(timelineDoc(), { kinds: [ARROWS] });
    store.select(['today']);
    s.runFrames();
    expect(editor.getOverlay().kindHandles.map(h => h.glyph)).toEqual([
      'up',
      'down',
      'left',
      'right',
    ]);
    const svg = drawn(editor.getOverlay());
    /** The three points of the chevron in handle `name`, from its centre. */
    const chevron = (name: string) => {
      const g = svg.querySelector(`[data-drawsmith-handle="${name}"]`);
      const ring = g?.querySelector('circle');
      const cx = Number(ring?.getAttribute('cx'));
      const cy = Number(ring?.getAttribute('cy'));
      const d = g?.querySelector('path')?.getAttribute('d') ?? '';
      expect(d).toMatch(/^M[^ML]+L[^ML]+L[^ML]+$/);
      const n = (d.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
      return [0, 2, 4].map(i => ({
        x: (n[i] ?? 0) - cx,
        y: (n[i + 1] ?? 0) - cy,
      }));
    };
    const [a, tip, b] = chevron('up');
    expect(tip?.y).toBeLessThan(a?.y ?? 0);
    expect(a?.y).toBe(b?.y);
    // Each other way is the same chevron turned about the middle.
    const up = chevron('up');
    const turnedBy = (name: string, c: number, sn: number) =>
      chevron(name).forEach((p, i) => {
        const q = up[i] ?? { x: 0, y: 0 };
        expect(p.x).toBeCloseTo(q.x * c - q.y * sn, 6);
        expect(p.y).toBeCloseTo(q.x * sn + q.y * c, 6);
      });
    turnedBy('right', 0, 1);
    turnedBy('down', -1, 0);
    turnedBy('left', 0, -1);
  });

  it('keep their name and state under a look of the page’s own', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.runFrames();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const stop = drawOverlays(editor, svg, {
      kindHandles: () => [
        { type: 'rect', x: -8, y: -8, width: 16, height: 16 },
      ],
    });
    const g = svg.querySelector('[data-drawsmith-overlay="kindHandles"]');
    expect(g?.getAttribute('data-drawsmith-handle')).toBe('addEvent');
    expect(g?.getAttribute('data-drawsmith-state')).toBe('run');
    expect(g?.getAttribute('transform')).toMatch(/^translate\(/);
    expect(g?.querySelector('rect')).not.toBeNull();
    expect(g?.querySelector('circle')).toBeNull();
    stop();
    // What is drawn is not what is pressed: the plus still adds.
    click(editor, handle(editor, 'addEvent'));
    expect(order(store.getState().doc)).toHaveLength(4);
  });
});
