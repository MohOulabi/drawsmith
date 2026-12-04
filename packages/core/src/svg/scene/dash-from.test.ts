import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramEdge, Point } from '../../model/types';
import { prepareRender } from '../../render/render';
import { DEFAULT_THEME } from '../../theme/theme';
import type { ScenePath } from './types';

/* Dashed lines merged at their `to` ends have different lengths, so dashes
   counted from their `from` ends fall out of step on the stretch they
   share. Such a line counts its dashes from its `to` end instead. */

/** The length of path data made of M, L and Q commands, the curves
 *  flattened finely: a reading of the drawn line apart from the scene's
 *  own sum. */
function lengthOf(d: string): number {
  const parts = d.match(/[MLQ][^MLQ]*/g) ?? [];
  let at: Point = { x: 0, y: 0 };
  let total = 0;
  for (const part of parts) {
    const n = part
      .slice(1)
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (part[0] === 'M') at = { x: n[0] as number, y: n[1] as number };
    else if (part[0] === 'L') {
      const to = { x: n[0] as number, y: n[1] as number };
      total += Math.hypot(to.x - at.x, to.y - at.y);
      at = to;
    } else {
      const c = { x: n[0] as number, y: n[1] as number };
      const to = { x: n[2] as number, y: n[3] as number };
      let prev = at;
      for (let i = 1; i <= 2000; i++) {
        const t = i / 2000;
        const u = 1 - t;
        const p = {
          x: u * u * at.x + 2 * u * t * c.x + t * t * to.x,
          y: u * u * at.y + 2 * u * t * c.y + t * t * to.y,
        };
        total += Math.hypot(p.x - prev.x, p.y - prev.y);
        prev = p;
      }
      at = to;
    }
  }
  return total;
}

const box = (id: string, x: number, y: number) => ({
  id,
  label: id,
  x,
  y,
  w: 120,
  h: 50,
});

/** Three dashed lines from boxes at different distances into one point of
 *  the top of `p`. */
function realisations(more: Partial<DiagramEdge> = {}): DiagramDoc {
  return {
    version: 1,
    nodes: [
      box('p', 240, 0),
      box('a', 0, 260),
      box('b', 240, 330),
      box('c', 520, 200),
    ],
    edges: ['a', 'b', 'c'].map(from => ({
      id: from,
      from,
      to: 'p',
      toPort: 'bottom' as const,
      toHead: 'triangle' as const,
      dash: true,
      ...more,
    })),
  };
}

async function lines(doc: DiagramDoc): Promise<Map<string, ScenePath>> {
  const out = await prepareRender(JSON.stringify(doc));
  if (out.status !== 'ok') throw new Error(out.status);
  const found = new Map<string, ScenePath>();
  for (const item of out.scene.items)
    if (item.part === 'edge')
      for (const el of item.elements)
        if (el.type === 'path' && el['data-drawsmith-piece'] === 'line')
          found.set(item.id ?? '', el);
  return found;
}

const PERIOD = 8;
const FIRST = 4;

describe('dashes of merged lines', () => {
  it('uses the theme dash this test reads', () => {
    expect(DEFAULT_THEME.edge.dash).toBe(`${FIRST} ${PERIOD - FIRST}`);
  });

  it('start with a whole dash at the shared end of every line', async () => {
    const found = await lines(realisations());
    expect(found.size).toBe(3);
    const ends = new Set<number>();
    for (const [, el] of found) {
      const phase =
        (((lengthOf(el.d) + (el.strokeDashoffset ?? 0)) % PERIOD) + PERIOD) %
        PERIOD;
      expect(phase, el.d).toBeCloseTo(FIRST, 1);
      ends.add(Math.round(phase * 10));
    }
    expect(ends.size).toBe(1);
    // The lines differ in length, so at least one needs an offset.
    expect([...found.values()].some(el => el.strokeDashoffset)).toBe(true);
  });

  it('are counted from the start of a line not merged at its end', async () => {
    const solo = realisations();
    solo.edges = solo.edges.slice(0, 1);
    const [el] = [...(await lines(solo)).values()];
    expect(el?.strokeDasharray).toBeDefined();
    expect(el?.strokeDashoffset).toBeUndefined();
  });

  it('stay as they were on a line merged at both ends', async () => {
    // x leaves s with y and arrives at p with z.
    const dashed = { dash: true, toHead: 'triangle' as const };
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        box('p', 0, 0),
        box('q', 400, 0),
        box('s', 200, 300),
        box('r', -200, 300),
      ],
      edges: [
        {
          id: 'x',
          from: 's',
          to: 'p',
          fromPort: 'top',
          toPort: 'bottom',
          ...dashed,
        },
        { id: 'y', from: 's', to: 'q', fromPort: 'top', ...dashed },
        { id: 'z', from: 'r', to: 'p', toPort: 'bottom', ...dashed },
      ],
    };
    const found = await lines(doc);
    expect(found.get('x')?.strokeDasharray).toBeDefined();
    expect(found.get('x')?.strokeDashoffset).toBeUndefined();
  });
});
