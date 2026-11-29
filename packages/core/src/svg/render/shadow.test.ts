import { describe, expect, it } from 'vitest';
import type { SceneShadow } from '../scene/types';
import { shadowNames } from './shadow';

const LOW: SceneShadow = {
  name: 'low',
  x: 0,
  y: 1,
  blur: 4,
  color: 'var(--drawsmith-shadow-low,#19151438)',
};

describe('the shadows a drawing uses', () => {
  it('are named once each, in the order met', () => {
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
