import { describe, expect, it } from 'vitest';
import { EMPTY_OVERLAY, type Overlay } from '../session/overlay';
import { layOutOverlay, type OverlayEntry } from './layout';
import { defaultLooks } from './looks';
import type { OverlayRecord } from './records';

const OVERLAY: Overlay = {
  ...EMPTY_OVERLAY,
  zoom: 2,
  selection: [{ type: 'node', id: 'a', box: { x: 0, y: 0, w: 40, h: 20 } }],
  handles: [{ handle: 'se', x: 40, y: 20 }],
  guides: [
    {
      type: 'align',
      axis: 'x',
      side: 'start',
      at: 0,
      from: 0,
      to: 9,
      boxes: [],
    },
    {
      type: 'align',
      axis: 'x',
      side: 'end',
      at: 40,
      from: 0,
      to: 9,
      boxes: [],
    },
  ],
};

/** Every record drawn, groups opened. */
function records(entries: readonly OverlayEntry[]): OverlayRecord[] {
  return entries.flatMap(e =>
    e.type === 'set' ? records(e.entries) : e.type === 'item' ? [...e.own] : [e]
  );
}

describe('layOutOverlay', () => {
  it('gives each item the library’s look, its state and its place', () => {
    const entries = layOutOverlay(OVERLAY);
    const outline = entries.find(e => e.type === 'item');
    expect(outline).toMatchObject({
      name: 'selection',
      state: 'selected',
      place: 'translate(0 0)',
    });
    if (outline?.type !== 'item') throw new Error('no item');
    expect(outline.own).toEqual(
      defaultLooks.selection(outline.item as never, OVERLAY)
    );
  });

  it('adds a host’s class after the library’s', () => {
    const drawn = records(
      layOutOverlay(OVERLAY, {
        changes: { selection: { className: 'mine' } },
      })
    );
    expect(drawn[0]?.className).toBe('drawsmith-selection mine');
  });

  it('draws the guides of one type as one path unless a look replaces them', () => {
    const merged = records(layOutOverlay(OVERLAY)).filter(
      r => r['data-drawsmith-overlay'] === 'guides'
    );
    expect(merged).toHaveLength(1);
    const apart = layOutOverlay(OVERLAY, {
      changes: { guides: { render: () => [] } },
    });
    const guides = apart.find(e => e.type === 'set' && e.key === 'guides');
    expect(guides?.type === 'set' && guides.entries.length).toBe(2);
  });

  it('knows no DOM', () => {
    expect(typeof document).toBe('undefined');
  });
});
