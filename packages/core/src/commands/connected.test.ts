import { describe, expect, it } from 'vitest';

import { connectedSelection } from './connected';
import { doc } from './test-commands';

/* A chain a → b → c → d, e → b, a lone f, a hidden edge c → f, and g
   holding x, which y points at. */
const DOC = doc({
  nodes: [
    { id: 'a' },
    { id: 'b' },
    { id: 'c' },
    { id: 'd' },
    { id: 'e' },
    { id: 'f' },
    { id: 'x', group: 'g' },
    { id: 'y' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'cd', from: 'c', to: 'd' },
    { id: 'eb', from: 'e', to: 'b' },
    { id: 'cf', from: 'c', to: 'f', hidden: true },
    { id: 'yx', from: 'y', to: 'x' },
  ],
  groups: [{ id: 'g' }],
});

describe('connectedSelection', () => {
  it('grows by one step each time, both ways along edges', () => {
    const one = connectedSelection(DOC, ['b']);
    expect(one).toEqual(['b', 'a', 'c', 'e', 'ab', 'bc', 'eb']);
    expect(connectedSelection(DOC, one)).toEqual([...one, 'd', 'cd']);
  });

  it('reaches everything connected, passing over hidden edges', () => {
    expect(new Set(connectedSelection(DOC, ['a'], true))).toEqual(
      new Set(['a', 'b', 'c', 'd', 'e', 'ab', 'bc', 'cd', 'eb'])
    );
  });

  it('gives a selected edge its two ends', () => {
    expect(connectedSelection(DOC, ['bc'])).toEqual(['bc', 'b', 'c']);
    expect(new Set(connectedSelection(DOC, ['cd'], true))).toEqual(
      new Set(['cd', 'a', 'b', 'c', 'd', 'e', 'ab', 'bc', 'eb'])
    );
  });

  it('lets a frame stand for what it holds', () => {
    expect(connectedSelection(DOC, ['g'])).toEqual(['g', 'y', 'yx']);
  });

  it('leaves a selection with nothing connected as it is', () => {
    expect(connectedSelection(DOC, ['f'], true)).toEqual(['f']);
    expect(connectedSelection(DOC, [])).toEqual([]);
  });
});
