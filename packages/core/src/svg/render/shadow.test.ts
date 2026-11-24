import { describe, expect, it } from 'vitest';
import type { SceneShadow } from '../scene/types';
import { collectShadows, shadowNames } from './shadow';

const LOW: SceneShadow = {
  name: 'low',
  x: 0,
  y: 1,
  blur: 4,
  color: 'var(--drawsmith-shadow-low,#19151438)',
  room: [-3, -2],
};

describe('the filters a writer hands out', () => {
  it("writes the region in the item's own box, exactly", () => {
    const shadows = collectShadows('p');
    const id = shadows.of(LOW);
    expect(id).toMatch(/^p-shadow-low-3-4-[0-9a-f]{8}$/);
    expect(shadows.filters).toEqual([
      {
        id,
        x: '-0.125',
        y: '-0.25',
        width: '1.25',
        height: '1.5',
        dx: '0',
        dy: '1',
        stdDeviation: '2',
        color: 'var(--drawsmith-shadow-low,#19151438)',
      },
    ]);
    const least = collectShadows('');
    least.of({ ...LOW, room: [-6, 6] });
    expect(least.filters[0]).toMatchObject({
      x: '-0.015625',
      width: '1.03125',
      y: '-64',
      height: '129',
    });
  });

  it('gives the same id for the same record and prefix, in any pass', () => {
    const a = collectShadows('p');
    const b = collectShadows('p');
    expect(a.of({ ...LOW })).toBe(b.of({ ...LOW, room: [-3, -2] }));
    expect(collectShadows('q').of(LOW)).not.toBe(a.of(LOW));
    expect(collectShadows('').of(LOW)).toBe(a.of(LOW)?.slice(2));
  });

  it('shares one filter between items drawn alike, and no others', () => {
    const shadows = collectShadows('p');
    const ids = [
      shadows.of(LOW),
      shadows.of({ ...LOW }),
      shadows.of({ ...LOW, room: [-3, -3] }),
      shadows.of({ ...LOW, blur: 5 }),
      shadows.of({ ...LOW, y: 2 }),
      shadows.of({ ...LOW, color: 'var(--drawsmith-shadow-low,#000)' }),
      shadows.of({ ...LOW, name: 'high' }),
    ];
    expect(ids[1]).toBe(ids[0]);
    expect(new Set(ids).size).toBe(6);
    expect(shadows.filters.map(f => f.id)).toEqual(ids.slice(1));
  });

  it('gives none for a record that cannot be drawn', () => {
    const shadows = collectShadows('p');
    const { room: _, ...bare } = LOW;
    for (const record of [
      undefined,
      bare,
      { ...LOW, room: [0, 7] },
      { ...LOW, room: [0.5, 0] },
      { ...LOW, room: [0] },
      { ...LOW, name: 'two words' },
      { ...LOW, name: '"><script>' },
      { ...LOW, name: '' },
      { ...LOW, x: Number.NaN },
      { ...LOW, blur: -1 },
      { ...LOW, blur: Number.POSITIVE_INFINITY },
      { ...LOW, color: '' },
    ])
      expect(shadows.of(record as SceneShadow | undefined)).toBeUndefined();
    expect(shadows.filters).toEqual([]);
  });

  it('names the shadows a list of items uses, each once', () => {
    expect(
      shadowNames([
        {},
        { shadow: LOW },
        { shadow: { ...LOW, name: 'high' } },
        { shadow: LOW },
        { shadow: { ...LOW, name: 'not a name' } },
      ])
    ).toEqual(['low', 'high']);
  });
});
