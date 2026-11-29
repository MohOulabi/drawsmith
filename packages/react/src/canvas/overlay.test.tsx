// @vitest-environment happy-dom
/* The snap guides as the canvas draws them: every guide of one kind in
   one path named for the kind, and nothing for a kind it does not know. */

import {
  EMPTY_OVERLAY,
  type Overlay,
  type SnapGuide,
} from '@drawsmith/dom/edit';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OverlayLayer } from './overlay';

afterEach(cleanup);

const LINE: SnapGuide = {
  kind: 'align',
  axis: 'x',
  at: 10,
  from: 0,
  to: 200,
  side: 'start',
  boxes: [{ id: 'a', side: 'start' }],
};
const LEVEL: SnapGuide = { ...LINE, axis: 'y', at: 40, from: 5, to: 300 };
const GAPS: SnapGuide = {
  kind: 'gap',
  axis: 'x',
  size: 50,
  gaps: [
    { before: 'a', after: 'b', start: 100, end: 150, at: 25 },
    { before: 'b', after: null, start: 250, end: 300, at: 25 },
  ],
};
const SIZES: SnapGuide = {
  kind: 'size',
  axis: 'x',
  size: 140,
  boxes: [
    { id: null, start: 20, end: 160, at: 260 },
    { id: 'top', start: 0, end: 140, at: 60 },
  ],
};

function paths(guides: readonly SnapGuide[], zoom = 1) {
  const overlay: Overlay = { ...EMPTY_OVERLAY, zoom, guides };
  const { container } = render(
    <svg>
      <title>overlay</title>
      <OverlayLayer overlay={overlay} />
    </svg>
  );
  return [...container.querySelectorAll('.drawsmith-guides path')].map(p => ({
    kind: p.getAttribute('data-drawsmith-guide'),
    d: p.getAttribute('d') ?? '',
  }));
}

describe('the snap guides drawn', () => {
  it('draws nothing with no guides', () => {
    expect(paths([])).toEqual([]);
  });

  it('draws every guide of a kind as one path named for the kind', () => {
    const drawn = paths([LINE, SIZES, GAPS, LEVEL]);
    expect(drawn.map(p => p.kind)).toEqual(['align', 'gap', 'size']);
    expect(drawn[0]?.d).toBe('M10 0V200M5 40H300');
    // A line across each gap with a tick at each end.
    expect(drawn[1]?.d.match(/M/g)).toHaveLength(6);
  });

  it('draws a size marker beyond each box, ticked at its ends and its middle', () => {
    const [size] = paths([SIZES]);
    expect(size?.kind).toBe('size');
    // Thirty-two pixels below each box's bottom, clear of the handles and
    // the connection points.
    expect(size?.d).toBe(
      'M20 292H160M20 288v8M90 288v8M160 288v8' +
        'M0 92H140M0 88v8M70 88v8M140 88v8'
    );
    // The same distance on screen at any zoom, and beside a box for a
    // height.
    const [far] = paths([SIZES], 0.5);
    expect(far?.d.startsWith('M20 324H160M20 316v16')).toBe(true);
    const [tall] = paths([{ ...SIZES, axis: 'y' }]);
    expect(tall?.d.startsWith('M292 20V160M288 20h8M288 90h8')).toBe(true);
  });

  it('draws nothing for a kind it does not know', () => {
    const later = { ...LINE, kind: 'later' } as unknown as SnapGuide;
    expect(paths([later])).toEqual([]);
    expect(paths([later, LINE]).map(p => p.kind)).toEqual(['align']);
  });
});

describe('a region chip drawn', () => {
  it('starts its words at the padding inside the chip, on a right to left page too', () => {
    for (const rtl of [false, true]) {
      const overlay: Overlay = {
        ...EMPTY_OVERLAY,
        zoom: 1,
        regions: [
          {
            id: 'region:1',
            box: { x: 0, y: 30, w: 300, h: 200 },
            chip: { x: rtl ? 220 : 0, y: 6, w: 80, h: 20 },
            words: 'Mind map',
            rtl,
            selected: false,
          },
        ],
      };
      const { container } = render(
        <svg>
          <title>overlay</title>
          <OverlayLayer overlay={overlay} />
        </svg>
      );
      const text = container.querySelector('.drawsmith-region-chip text');
      // Text set right to left starts at its right end.
      expect(text?.getAttribute('text-anchor')).toBe('start');
      expect(text?.getAttribute('direction')).toBe(rtl ? 'rtl' : 'ltr');
      expect(Number(text?.getAttribute('x'))).toBe(rtl ? 293 : 7);
      cleanup();
    }
  });
});
