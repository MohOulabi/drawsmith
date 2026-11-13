import { describe, expect, it } from 'vitest';
import { flattenSvg } from '../flatten/flatten';
import { DEFAULT_MAX_PIXELS, isFlat, preparePng, sizedSvg } from './prepare';

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
  '<style>:root{--drawsmith-surface:#fff}@media (prefers-color-scheme: dark){:root{--drawsmith-surface:#111}}</style>' +
  '<g class="drawsmith-background" data-drawsmith-kind="background"><path d="M0 0H200V100H0Z" fill="var(--drawsmith-surface)" stroke="none"/></g>' +
  '<g class="drawsmith-node" data-drawsmith-kind="node" data-drawsmith-id="a"><path d="M10 10H90V50H10Z" fill="var(--drawsmith-surface)" stroke="#000"/></g>' +
  '</svg>';

describe('preparePng', () => {
  it('flattens for the mode and works out the size at the scale', () => {
    const p = preparePng(SVG, { scale: 2, colorMode: 'dark' });
    expect(p.width).toBe(400);
    expect(p.height).toBe(200);
    expect(p.svg).toContain('#111');
    expect(isFlat(p.svg)).toBe(true);
    expect(p.fill).toBeUndefined();
  });

  it('rounds a fractional size up', () => {
    const p = preparePng(SVG, { scale: 1.5 });
    expect(p.width).toBe(300);
    expect(preparePng(SVG, { scale: 1.333 }).width).toBe(267);
  });

  it('refuses a scale that is not above 0', () => {
    for (const scale of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => preparePng(SVG, { scale })).toThrow(RangeError);
  });

  it('refuses a picture over the size limit, before drawing', () => {
    expect(() => preparePng(SVG, { scale: 2, maxPixels: 1000 })).toThrow(
      /400 by 200 pixels, over the limit of 1,000 pixels/
    );
    expect(() => preparePng(SVG, { scale: 100 })).toThrow(
      /16384 pixels a side/
    );
    const big = SVG.replace(
      'width="200" height="100"',
      'width="8000" height="6000"'
    );
    expect(() => preparePng(big)).toThrow(RangeError);
    expect(8000 * 6000).toBeGreaterThan(DEFAULT_MAX_PIXELS);
  });

  it('draws a flat SVG as it is, and its background as asked', () => {
    const flat = flattenSvg(SVG, { colorMode: 'dark' });
    expect(preparePng(flat, { colorMode: 'light' }).svg).toBe(flat);
    const none = preparePng(flat, { background: false });
    expect(none.svg).not.toContain('data-drawsmith-kind="background"');
    expect(none.fill).toBeUndefined();
    const red = preparePng(flat, { background: '#ff0000' });
    expect(red.svg).not.toContain('data-drawsmith-kind="background"');
    expect(red.fill).toBe('#ff0000');
  });

  it('throws on what is not an SVG', () => {
    expect(() => preparePng('not svg at all')).toThrow();
    expect(() =>
      preparePng('<svg xmlns="http://www.w3.org/2000/svg"/>')
    ).toThrow(/no width and height/);
  });

  it('sizes the root to the PNG and keeps the view box', () => {
    const p = preparePng(SVG, { scale: 3 });
    const sized = sizedSvg(p);
    expect(sized).toContain('width="600"');
    expect(sized).toContain('height="300"');
    expect(sized).toContain('viewBox="0 0 200 100"');
  });
});
