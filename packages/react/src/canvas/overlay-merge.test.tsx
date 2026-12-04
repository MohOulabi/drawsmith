// @vitest-environment happy-dom
/* The ring on the end of other lines a dragged end lands on, and the
   lines the drop moves, as the canvas draws them. */

import {
  type ConnectOverlay,
  EMPTY_OVERLAY,
  type Overlay,
} from '@drawsmith/dom/edit';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OverlayLayer } from './overlay';

afterEach(cleanup);

const CONNECT: ConnectOverlay = {
  ports: [],
  ends: [],
  preview: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ],
  target: null,
  side: null,
  head: true,
  refused: null,
  slide: null,
};

function drawn(connect: ConnectOverlay, touch = false) {
  const overlay: Overlay = { ...EMPTY_OVERLAY, zoom: 2, connect, touch };
  const { container } = render(
    <svg>
      <title>overlay</title>
      <OverlayLayer overlay={overlay} />
    </svg>
  );
  return container;
}

describe('a drop on the end of other lines', () => {
  it('draws no ring and no moved lines without one', () => {
    const c = drawn(CONNECT);
    expect(c.querySelector('.drawsmith-merge')).toBeNull();
    expect(c.querySelectorAll('.drawsmith-connect-moved')).toHaveLength(0);
  });

  it('draws a whole ring where the lines merge, the same size on screen', () => {
    const c = drawn({
      ...CONNECT,
      merge: { x: 100, y: 0, count: 2, merges: true, text: 'Merges' },
    });
    const ring = c.querySelector('.drawsmith-merge');
    expect(ring?.getAttribute('data-drawsmith-merge')).toBe('merges');
    expect(ring?.getAttribute('cx')).toBe('100');
    expect(ring?.getAttribute('r')).toBe('5');
    expect(ring?.getAttribute('stroke-dasharray')).toBeNull();
  });

  it('draws an open ring where they do not, larger for a finger', () => {
    const c = drawn(
      {
        ...CONNECT,
        merge: { x: 100, y: 0, count: 1, merges: false, text: 'Same point' },
      },
      true
    );
    const ring = c.querySelector('.drawsmith-merge');
    expect(ring?.getAttribute('data-drawsmith-merge')).toBe('apart');
    expect(ring?.getAttribute('stroke-dasharray')).toBe('3 3');
    expect(Number(ring?.getAttribute('r'))).toBeGreaterThan(5);
  });

  it('draws every line the drop moves', () => {
    const c = drawn({
      ...CONNECT,
      moved: [
        [
          { x: 0, y: 50 },
          { x: 100, y: 50 },
          { x: 100, y: 0 },
        ],
      ],
    });
    const moved = c.querySelectorAll('.drawsmith-connect-moved');
    expect(moved).toHaveLength(1);
    expect(moved[0]?.getAttribute('d')).toBe('M0 50L100 50L100 0');
  });
});
