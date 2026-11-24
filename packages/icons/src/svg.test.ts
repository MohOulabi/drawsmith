import { describe, expect, it } from 'vitest';
import { svgIconSet } from './svg';

const GATE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="#c00" stroke-width="2"><path d="m4 4 16 0"/><path d="m4 20 16 0"/></svg>';

describe('svgIconSet', () => {
  const set = svgIconSet(
    {
      gate: GATE,
      bad: '<svg viewBox="0 0 1 1"><script>x()</script></svg>',
      words: 'not an icon',
    },
    { prefix: 'acme', label: 'Acme' }
  );

  it('draws each SVG under its prefixed name, in the node colour', () => {
    expect(set.prefix).toBe('acme');
    expect(set.label).toBe('Acme');
    expect(set.has('acme:gate')).toBe(true);
    expect(set.has('gate')).toBe(false);
    expect(set.get('acme:gate')).toEqual({
      viewBox: [0, 0, 24, 24],
      paths: [{ d: 'M4 4l16 0M4 20l16 0', paint: 'stroke', strokeWidth: 2 }],
    });
  });

  it('keeps the colours of the files when asked', () => {
    const kept = svgIconSet(
      { gate: GATE },
      { prefix: 'acme', glyphColors: 'keep' }
    );
    expect(kept.get('acme:gate')?.paths[0]?.color).toBe('#cc0000');
    expect(kept.label).toBeUndefined();
  });

  it('lists every name in order and says why one is not drawn', () => {
    expect(set.names()).toEqual(['acme:gate', 'acme:bad', 'acme:words']);
    expect(set.explain('acme:gate')).toBeUndefined();
    expect(set.has('acme:bad')).toBe(false);
    expect(set.get('acme:bad')).toBeUndefined();
    expect(set.explain('acme:bad')).toMatch(/^refused: it holds a script/);
    expect(set.explain('acme:words')).toMatch(/not well formed|not an <svg>/);
    expect(set.explain('acme:none')).toMatch(/no icon "none"/);
    expect(set.explain('other:gate')).toMatch(/not in the set "acme"/);
  });

  it('does not take a name from the object it was given by mistake', () => {
    expect(set.has('acme:toString')).toBe(false);
    expect(set.has('acme:constructor')).toBe(false);
  });

  it('needs a plain prefix', () => {
    expect(() => svgIconSet({}, { prefix: 'My Icons' })).toThrow(/prefix/);
    expect(() => svgIconSet({}, { prefix: '' })).toThrow(/prefix/);
  });
});
