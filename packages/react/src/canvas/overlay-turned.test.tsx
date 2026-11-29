// @vitest-environment happy-dom
/* A turned node as the overlay draws it: its outline turned with it about
   the centre of its box, one by one and merged among many; the handle
   that turns it, with its line to the corner; and the angle by the
   pointer, kept clear of the node. */

import { EMPTY_OVERLAY, type Outline, type Overlay } from '@drawsmith/dom/edit';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OverlayLayer } from './overlay';

afterEach(cleanup);

function drawn(overlay: Overlay) {
  return render(
    <svg>
      <title>overlay</title>
      <OverlayLayer overlay={overlay} />
    </svg>
  ).container;
}

const TURNED: Outline = {
  kind: 'node',
  id: 'a',
  box: { x: 0, y: 0, w: 120, h: 60 },
  angle: 30,
};

describe('a turned outline', () => {
  it('is drawn turned about the centre of its box', () => {
    const c = drawn({ ...EMPTY_OVERLAY, selection: [TURNED] });
    const rect = c.querySelector('.drawsmith-overlay rect');
    expect(rect?.getAttribute('transform')).toBe('rotate(30 60 30)');
    const upright = drawn({
      ...EMPTY_OVERLAY,
      selection: [{ kind: 'node', id: 'b', box: TURNED.box }],
    });
    expect(
      upright
        .querySelector('.drawsmith-overlay rect')
        ?.hasAttribute('transform')
    ).toBe(false);
  });

  it('is drawn by its turned corners among many', () => {
    const many: Outline[] = Array.from({ length: 120 }, (_, i) => ({
      ...TURNED,
      id: `n${i}`,
      angle: i === 0 ? 90 : 0,
    }));
    const c = drawn({ ...EMPTY_OVERLAY, selection: many });
    const d = c.querySelector('.drawsmith-overlay path')?.getAttribute('d');
    // The first box, a quarter turn about (60, 30) and 4 out: from
    // (26, -34) round to (94, 94).
    expect(d?.startsWith('M94 -34L94 94L26 94L26 -34Z')).toBe(true);
  });
});

describe('the rotate handle', () => {
  it('is a round handle with a line to its corner', () => {
    const c = drawn({
      ...EMPTY_OVERLAY,
      rotate: {
        id: 'a',
        x: 135.56,
        y: -15.56,
        corner: { x: 120, y: 0 },
        angle: 0,
        cx: 60,
        cy: 30,
      },
    });
    const circle = c.querySelector('.drawsmith-rotate circle');
    expect(circle?.getAttribute('data-drawsmith-rotate')).toBe('a');
    expect(circle?.getAttribute('cx')).toBe('135.56');
    expect(circle?.getAttribute('r')).toBe('5');
    const line = c.querySelector('.drawsmith-rotate line');
    expect(Number(line?.getAttribute('x1'))).toBeGreaterThan(120);
    expect(Number(line?.getAttribute('x2'))).toBeLessThan(135.56);
    expect(drawn(EMPTY_OVERLAY).querySelector('.drawsmith-rotate')).toBeNull();
  });

  it('shows the angle beyond the pointer, away from the node', () => {
    const at = (x: number, y: number) => {
      const t = drawn({
        ...EMPTY_OVERLAY,
        hint: { x, y, text: '45°', back: null, away: { x: 0, y: 0 } },
      }).querySelector('.drawsmith-hint');
      return {
        x: Number(t?.getAttribute('x')),
        y: Number(t?.getAttribute('y')),
        anchor: t?.getAttribute('text-anchor'),
      };
    };
    // Right of the centre: after the pointer, running right.
    expect(at(100, 0)).toEqual({ x: 124, y: 0, anchor: 'start' });
    // Left of it: before the pointer, running left.
    expect(at(-100, 0)).toEqual({ x: -124, y: 0, anchor: 'end' });
    // Below it: under the pointer, centred.
    expect(at(0, 100)).toEqual({ x: 0, y: 124, anchor: 'middle' });
  });
});
