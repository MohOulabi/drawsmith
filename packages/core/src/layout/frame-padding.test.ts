import { describe, expect, it } from 'vitest';

import { frameRoom } from '../geometry/frame-room';
import type { Rect } from '../geometry/types';
import type { DiagramDoc, GroupLayout, Padding } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { createTheme, DEFAULT_THEME } from '../theme/theme';
import { frameInsets, frameMinWidth } from './graph';
import { layoutDoc } from './layout-doc';
import { testSizes } from './test-sizes';

/** One frame round two placed nodes, with the padding given. */
function framed(
  padding: number | Padding | undefined,
  extra: { label?: string; layout?: GroupLayout } = {}
): DiagramDoc {
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', group: 'g', x: 100, y: 100, w: 80, h: 40 },
      { id: 'b', label: 'B', group: 'g', x: 260, y: 100, w: 80, h: 40 },
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b' }],
    groups: [
      {
        id: 'g',
        ...extra,
        ...(padding === undefined ? {} : { style: { padding } }),
      },
    ],
  };
}

const MEASURER = createTableMeasurer(DEFAULT_FACES);

async function frameOf(
  doc: DiagramDoc,
  positions?: 'fresh',
  framePadding?: number
): Promise<{ frame: Rect; nodes: Map<string, Rect> }> {
  const sizes = testSizes(doc);
  const out = await layoutDoc(
    doc,
    framePadding === undefined ? sizes : { ...sizes, framePadding },
    positions && { positions }
  );
  if (!out.ok) throw new Error(out.reason);
  const frame = out.geometry.groups.find(g => g.id === 'g');
  if (!frame) throw new Error('no frame');
  return { frame, nodes: new Map(out.geometry.nodes.map(n => [n.id, n])) };
}

describe("a frame's room", () => {
  it('is the default room where the group gives no padding', () => {
    for (const title of [undefined, { w: 60, h: 16 }]) {
      expect(frameRoom(title, undefined)).toEqual(frameInsets(title));
    }
  });

  it('takes a number on every side, the top below a title', () => {
    expect(frameRoom(undefined, 30)).toEqual([30, 30, 30, 30]);
    expect(frameRoom({ w: 60, h: 16 }, 30)).toEqual([10 + 16 + 30, 30, 30, 30]);
  });

  it('takes each side it names, the others at the default', () => {
    expect(frameRoom(undefined, { l: 4, b: 40 })).toEqual([16, 16, 40, 4]);
    expect(frameRoom({ w: 60, h: 16 }, { r: 2 })).toEqual([36, 2, 16, 16]);
  });
});

describe('a frame with padding, fitted round placed members', () => {
  it('leaves that room on every side', async () => {
    const { frame } = await frameOf(framed(30));
    expect(frame).toEqual({ id: 'g', x: 70, y: 70, w: 300, h: 100 });
  });

  it('leaves the default room without it', async () => {
    const { frame } = await frameOf(framed(undefined));
    expect(frame).toEqual({ id: 'g', x: 84, y: 84, w: 272, h: 72 });
  });

  it('keeps the room below its title, and is never narrower than it', async () => {
    const doc = framed({ t: 2, r: 0, b: 0, l: 0 }, { label: 'Title' });
    const title = testSizes(doc).groupTitles[0];
    if (!title) throw new Error('no title');
    const { frame } = await frameOf(doc);
    expect(frame.y).toBe(100 - (10 + title.h + 2));
    expect(frame.x).toBe(100);
    expect(frame.w).toBe(Math.max(240, frameMinWidth(title)));
  });
});

describe('a frame with padding, laid out afresh', () => {
  it('holds its members with that room round them', async () => {
    const { frame, nodes } = await frameOf(framed(40), 'fresh');
    const inner = [...nodes.values()];
    const x0 = Math.min(...inner.map(n => n.x));
    const y0 = Math.min(...inner.map(n => n.y));
    const x1 = Math.max(...inner.map(n => n.x + n.w));
    const y1 = Math.max(...inner.map(n => n.y + n.h));
    expect(x0 - frame.x).toBe(40);
    expect(y0 - frame.y).toBe(40);
    expect(frame.x + frame.w - x1).toBe(40);
    expect(frame.y + frame.h - y1).toBe(40);
  });
});

describe('a stack with padding', () => {
  it('seats its members inside that room', async () => {
    const doc = framed(24, { layout: { name: 'stack', gap: 8 } });
    const { frame, nodes } = await frameOf(doc);
    const a = nodes.get('a');
    const b = nodes.get('b');
    if (!a || !b) throw new Error('not seated');
    expect(a.x - frame.x).toBe(24);
    expect(a.y - frame.y).toBe(24);
    expect(b.y).toBe(a.y + a.h + 8);
    expect(frame.y + frame.h - (b.y + b.h)).toBe(24);
  });
});

describe("a theme's padding for frames", () => {
  const themed = createTheme({ frame: { padding: 30 } });

  it('is absent in the default theme, so sizes carry none', () => {
    const doc = framed(undefined);
    const { sizes } = measure(doc, {
      shapes: shapeRegistry(),
      measurer: MEASURER,
    });
    expect(DEFAULT_THEME.frame.padding).toBeUndefined();
    expect('framePadding' in sizes).toBe(false);
  });

  it('reaches layout through the sizes measured in it', async () => {
    const doc = framed(undefined);
    const { sizes } = measure(doc, {
      shapes: shapeRegistry(),
      measurer: MEASURER,
      theme: themed,
    });
    expect(sizes.framePadding).toBe(30);
    const out = await layoutDoc(doc, { ...testSizes(doc), framePadding: 30 });
    if (!out.ok) throw new Error(out.reason);
    expect(out.geometry.groups[0]).toEqual({
      id: 'g',
      x: 70,
      y: 70,
      w: 300,
      h: 100,
    });
  });

  it("gives way to a frame's own padding", async () => {
    const doc = framed(4);
    const out = await layoutDoc(doc, { ...testSizes(doc), framePadding: 30 });
    if (!out.ok) throw new Error(out.reason);
    expect(out.geometry.groups[0]).toEqual({
      id: 'g',
      x: 96,
      y: 96,
      w: 248,
      h: 48,
    });
  });

  it('seats a stack inside that room', async () => {
    const doc = framed(undefined, { layout: { name: 'stack', gap: 8 } });
    const { frame, nodes } = await frameOf(doc, undefined, 24);
    const a = nodes.get('a');
    if (!a) throw new Error('not seated');
    expect(a.x - frame.x).toBe(24);
    expect(a.y - frame.y).toBe(24);
  });

  it('is the room laid out afresh', async () => {
    const { frame, nodes } = await frameOf(framed(undefined), 'fresh', 40);
    const x0 = Math.min(...[...nodes.values()].map(n => n.x));
    expect(x0 - frame.x).toBe(40);
  });
});
