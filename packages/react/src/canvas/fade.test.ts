import type { Scene } from '@drawsmith/core/svg';
import { describe, expect, it } from 'vitest';
import { startTransition, type TransitionPlan } from '../diagram/transition';
import { startGlide } from './glide';

/** An element that records what it is asked to animate. */
function item(kind: string, id: string, part: string, calls: unknown[][]) {
  const attrs: Record<string, string> = {
    'data-drawsmith-kind': kind,
    'data-drawsmith-id': id,
    class: `drawsmith-${part}`,
  };
  return {
    getAttribute: (name: string) => attrs[name] ?? null,
    animate: (frames: unknown, options: unknown) => {
      calls.push([frames, options]);
      return {};
    },
  };
}

function layerOf(children: unknown[]): Element {
  return {
    children,
    ownerDocument: {
      defaultView: { matchMedia: () => ({ matches: false }) },
    },
  } as unknown as Element;
}

const SCENE: Scene = {
  viewBox: { x: 0, y: 0, w: 1, h: 1 },
  title: '',
  description: '',
  items: [],
};

/* An item drawn below full opacity must fade in to that opacity and no
   further: a fade that named 1 as its end would show it in full and then
   drop it back. One keyframe at the start leaves the end to the value the
   element has. */
describe('a fade in', () => {
  const START = [{ opacity: 0, offset: 0 }];

  it("ends at the item's own opacity when a drawing grows", () => {
    const calls: unknown[][] = [];
    const plan: TransitionPlan = {
      scene: SCENE,
      before: SCENE,
      moves: new Map(),
      fresh: new Set(['node:node:a']),
      redrawn: new Set(['edge:edge:e']),
      leaving: new Set(),
      large: false,
      farthest: 0,
    };
    startTransition(
      layerOf([
        item('node', 'a', 'node', calls),
        item('edge', 'e', 'edge', calls),
        item('node', 'still', 'node', calls),
      ]),
      plan,
      new WeakMap()
    );
    expect(calls.map(c => c[0])).toEqual([START, START]);
  });

  it("ends at the item's own opacity when an editor tidies", () => {
    const calls: unknown[][] = [];
    startGlide(
      layerOf([item('edge', 'e', 'edge', calls)]),
      { id: 1, from: new Map(), redrawn: new Set(['e']) },
      { nodes: [], groups: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } }
    );
    expect(calls.map(c => c[0])).toEqual([START]);
  });
});
