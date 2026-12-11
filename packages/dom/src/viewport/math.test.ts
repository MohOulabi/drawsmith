import { describe, expect, it } from 'vitest';
import {
  axisRange,
  canPan,
  clampView,
  clampZoom,
  type Frame,
  fitView,
  lowestZoom,
  readableView,
  readableZoom,
  touchActionFor,
  type Viewport,
  wheelPixels,
  wheelZoomFactor,
  zoomAbout,
} from './math';

const BOUNDS = { x: 100, y: 50, w: 400, h: 200 };

function frame(over: Partial<Frame> = {}): Frame {
  return {
    bounds: BOUNDS,
    size: { width: 400, height: 300 },
    padding: 20,
    mode: 'embedded',
    minZoom: 0.1,
    maxZoom: 8,
    ...over,
  };
}

function toElement(v: Viewport, x: number, y: number): [number, number] {
  return [x * v.zoom + v.x, y * v.zoom + v.y];
}

describe('clampZoom', () => {
  it('keeps the zoom within its limits', () => {
    expect(clampZoom(20, 0.1, 8)).toBe(8);
    expect(clampZoom(0.01, 0.1, 8)).toBe(0.1);
    expect(clampZoom(2, 0.1, 8)).toBe(2);
  });

  it('never returns NaN, zero or Infinity', () => {
    for (const z of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
      const out = clampZoom(z, 0.1, 8);
      expect(Number.isFinite(out) && out > 0).toBe(true);
    }
  });
});

describe('zoomAbout', () => {
  it('keeps the point under the pointer still', () => {
    const v = { x: 30, y: -40, zoom: 1.5 };
    const px = 123;
    const py = 77;
    const cx = (px - v.x) / v.zoom;
    const cy = (py - v.y) / v.zoom;
    for (const z of [0.3, 1, 2.75, 6]) {
      const next = zoomAbout(v, z, px, py, 0.1, 8);
      const [ex, ey] = toElement(next, cx, cy);
      expect(ex).toBeCloseTo(px, 9);
      expect(ey).toBeCloseTo(py, 9);
    }
  });

  it('keeps the point still at the limits too', () => {
    const v = { x: 0, y: 0, zoom: 1 };
    const next = zoomAbout(v, 100, 50, 60, 0.1, 8);
    expect(next.zoom).toBe(8);
    expect(toElement(next, 50, 60)).toEqual([50, 60]);
  });
});

describe('fitView', () => {
  it('fits the bounds inside the padding and centres them', () => {
    const v = fitView(BOUNDS, { width: 400, height: 300 }, 20, 0.1, 8, 1);
    if (!v) throw new Error('expected a viewport');
    // 360 px of width for 400 units is the tighter axis.
    expect(v.zoom).toBeCloseTo(0.9, 9);
    const [left, top] = toElement(v, BOUNDS.x, BOUNDS.y);
    const [right, bottom] = toElement(
      v,
      BOUNDS.x + BOUNDS.w,
      BOUNDS.y + BOUNDS.h
    );
    expect(left).toBeCloseTo(20, 9);
    expect(right).toBeCloseTo(380, 9);
    expect((top + bottom) / 2).toBeCloseTo(150, 9);
  });

  it('does not blow a small diagram up beyond the fit limit', () => {
    const v = fitView(
      { x: 0, y: 0, w: 10, h: 10 },
      { width: 400, height: 300 },
      20,
      0.1,
      8,
      1
    );
    expect(v?.zoom).toBe(1);
    expect(v && toElement(v, 5, 5)).toEqual([200, 150]);
  });

  it('returns null for an element with no size', () => {
    expect(fitView(BOUNDS, { width: 0, height: 0 }, 20, 0.1, 8, 1)).toBeNull();
    expect(fitView(BOUNDS, { width: 300, height: 0 }, 20, 0.1, 8, 1)).toBe(
      null
    );
  });

  it('copes with empty bounds and a tiny element', () => {
    const v = fitView(
      { x: 5, y: 5, w: 0, h: 0 },
      { width: 2, height: 2 },
      20,
      0.1,
      8,
      1
    );
    expect(v && [v.x, v.y, v.zoom].every(Number.isFinite)).toBe(true);
  });
});

describe('lowestZoom', () => {
  it('is the minimum for content that fits at it', () => {
    expect(lowestZoom(0.1, BOUNDS, { width: 400, height: 300 }, 20)).toBe(0.1);
  });

  it('goes below the minimum to what fitting very large content needs', () => {
    const huge = { x: 0, y: 0, w: 127_000, h: 9_000 };
    const z = lowestZoom(0.1, huge, { width: 1_000, height: 600 }, 20);
    expect(z).toBeCloseTo(960 / 127_000, 12);
    const v = fitView(huge, { width: 1_000, height: 600 }, 20, z, 8, 1);
    expect(v?.zoom).toBeCloseTo(z, 12);
    const [left] = v ? toElement(v, 0, 0) : [0];
    const [right] = v ? toElement(v, 127_000, 0) : [0];
    expect(left).toBeCloseTo(20, 6);
    expect(right).toBeCloseTo(980, 6);
  });

  it('is the minimum without bounds or a size', () => {
    expect(lowestZoom(0.1, null, { width: 400, height: 300 }, 20)).toBe(0.1);
    expect(lowestZoom(0.1, BOUNDS, { width: 0, height: 0 }, 20)).toBe(0.1);
  });
});

describe('axisRange and clampView', () => {
  it('keeps content that fits inside the padded element', () => {
    const [lo, hi] = axisRange(0, 100, 1, 400, 20, 'embedded');
    expect(lo).toBe(20);
    expect(hi).toBe(400 - 20 - 100);
  });

  it('scrolls overflowing content between its padded edges', () => {
    const [lo, hi] = axisRange(0, 1000, 1, 400, 20, 'embedded');
    expect(hi).toBe(20);
    expect(lo).toBe(400 - 20 - 1000);
  });

  it('keeps a strip of content on screen in full-page mode', () => {
    const [lo, hi] = axisRange(0, 1000, 1, 400, 20, 'full-page');
    expect(lo).toBe(48 - 1000);
    expect(hi).toBe(400 - 48);
  });

  it('never lets content leave the element', () => {
    const f = frame({ mode: 'full-page' });
    const far = clampView({ x: 1e6, y: -1e6, zoom: 1 }, f);
    const [right] = toElement(far, BOUNDS.x, 0);
    const [, bottom] = toElement(far, 0, BOUNDS.y + BOUNDS.h);
    expect(right).toBeLessThan(400);
    expect(bottom).toBeGreaterThan(0);
  });

  it('repairs a viewport with NaN in it', () => {
    const v = clampView({ x: Number.NaN, y: 0, zoom: Number.NaN }, frame());
    expect([v.x, v.y, v.zoom].every(Number.isFinite)).toBe(true);
  });

  it('leaves the translation alone without bounds or size', () => {
    const v = { x: 5, y: 6, zoom: 2 };
    expect(clampView(v, frame({ bounds: null }))).toEqual(v);
    expect(clampView(v, frame({ size: { width: 0, height: 0 } }))).toEqual(v);
  });
});

describe('canPan, the embedded rule', () => {
  const fitted = fitView(BOUNDS, { width: 400, height: 300 }, 20, 0.1, 8, 1);
  if (!fitted) throw new Error('expected a viewport');

  it('says no in every direction while the content fits', () => {
    for (const [dx, dy] of [
      [0, 50],
      [0, -50],
      [50, 0],
      [-50, 0],
    ] as const) {
      expect(canPan(fitted, frame(), dx, dy)).toBe(false);
    }
  });

  it('says yes towards the hidden content and no at the edge', () => {
    const f = frame();
    // Zoomed in, scrolled to the top-left padded edge.
    const zoomed = clampView({ x: 1e6, y: 1e6, zoom: 2 }, f);
    expect(canPan(zoomed, f, 0, 40)).toBe(false); // nothing above
    expect(canPan(zoomed, f, 40, 0)).toBe(false); // nothing to the left
    expect(canPan(zoomed, f, 0, -40)).toBe(true); // more below
    expect(canPan(zoomed, f, -40, 0)).toBe(true); // more to the right
  });

  it('always says yes in full-page mode until the keep-visible strip', () => {
    const f = frame({ mode: 'full-page' });
    expect(canPan(fitted, f, 0, 50)).toBe(true);
    const far = clampView({ x: 1e6, y: 0, zoom: 1 }, f);
    expect(canPan(far, f, 50, 0)).toBe(false);
  });

  it('says no in embedded mode without bounds', () => {
    expect(canPan(fitted, frame({ bounds: null }), 0, 50)).toBe(false);
  });
});

describe('touchActionFor', () => {
  it('lets the page scroll while the diagram fits', () => {
    const v = fitView(BOUNDS, { width: 400, height: 300 }, 20, 0.1, 8, 1);
    if (!v) throw new Error('expected a viewport');
    expect(touchActionFor(v, frame())).toBe('pan-x pan-y');
  });

  it('gives the page only the axis the diagram cannot use', () => {
    const wide = frame({ bounds: { x: 0, y: 0, w: 2000, h: 100 } });
    expect(touchActionFor({ x: 0, y: 0, zoom: 1 }, wide)).toBe('pan-y');
    const tall = frame({ bounds: { x: 0, y: 0, w: 100, h: 2000 } });
    expect(touchActionFor({ x: 0, y: 0, zoom: 1 }, tall)).toBe('pan-x');
  });

  it('takes every touch when zoomed in or in full-page mode', () => {
    expect(touchActionFor({ x: 0, y: 0, zoom: 4 }, frame())).toBe('none');
    expect(
      touchActionFor({ x: 0, y: 0, zoom: 1 }, frame({ mode: 'full-page' }))
    ).toBe('none');
  });
});

describe('wheel input', () => {
  const size = { width: 400, height: 300 };

  it('converts lines and pages to pixels', () => {
    expect(
      wheelPixels({ deltaX: 0, deltaY: 3, deltaMode: 1, shiftKey: false }, size)
    ).toEqual({ x: 0, y: 48 });
    expect(
      wheelPixels({ deltaX: 1, deltaY: 1, deltaMode: 2, shiftKey: false }, size)
    ).toEqual({ x: 400, y: 300 });
  });

  it('turns a shifted vertical wheel sideways', () => {
    expect(
      wheelPixels({ deltaX: 0, deltaY: 10, deltaMode: 0, shiftKey: true }, size)
    ).toEqual({ x: 10, y: 0 });
  });

  it('zooms in for a negative delta and caps a mouse notch', () => {
    expect(wheelZoomFactor(-10)).toBeGreaterThan(1);
    expect(wheelZoomFactor(10)).toBeLessThan(1);
    expect(wheelZoomFactor(100)).toBe(wheelZoomFactor(25));
    expect(wheelZoomFactor(10) * wheelZoomFactor(-10)).toBeCloseTo(1, 12);
  });
});

describe('readableZoom', () => {
  it('reads a label size against the theme label size', () => {
    expect(readableZoom(12, 12)).toBe(1);
    expect(readableZoom(14.5)).toBe(1);
    expect(readableZoom(7.25)).toBe(0.5);
  });

  it('is off for anything but a positive number', () => {
    expect(readableZoom(undefined)).toBe(0);
    expect(readableZoom(0)).toBe(0);
    expect(readableZoom(-3)).toBe(0);
    expect(readableZoom(Number.NaN)).toBe(0);
    expect(readableZoom(12, 0)).toBe(0);
  });
});

describe('readableView', () => {
  // A wide flow, 2000 by 300, in a phone's 375 by 600.
  const wide = { x: 0, y: 0, w: 2000, h: 300 };
  const phone = { width: 375, height: 600 };
  const fit = fitView(wide, phone, 0, 0.01, 8, 1) as Viewport;

  it('keeps a fit that already shows the text at the least size', () => {
    expect(readableView(wide, phone, 0, fit, fit.zoom, 'left', 0.1, 8)).toBe(
      fit
    );
    expect(readableView(wide, phone, 0, fit, 0, 'left', 0.1, 8)).toBe(fit);
  });

  it('opens a wide flow at the least zoom from its left edge', () => {
    const v = readableView(wide, phone, 0, fit, 0.8, 'left', 0.1, 8);
    expect(v.zoom).toBe(0.8);
    expect(v.x).toBe(0);
    // 240 high at that zoom fits in 600: centred down.
    expect(v.y).toBe(300 - 150 * 0.8);
  });

  it('opens from the right edge for right to left', () => {
    const v = readableView(wide, phone, 8, fit, 0.8, 'right', 0.1, 8);
    expect(v.x + 2000 * 0.8).toBe(375 - 8);
  });

  it('starts at the top when the content is taller than the element', () => {
    const tall = { x: 50, y: 40, w: 2000, h: 3000 };
    const f = fitView(tall, phone, 0, 0.01, 8, 1) as Viewport;
    const v = readableView(tall, phone, 10, f, 0.8, 'left', 0.1, 8);
    expect(v.y).toBe(10 - 40 * 0.8);
    expect(v.x).toBe(10 - 50 * 0.8);
  });

  it('stays within the highest zoom', () => {
    const v = readableView(wide, phone, 0, fit, 4, 'left', 0.1, 2);
    expect(v.zoom).toBe(2);
  });
});
