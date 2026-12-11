import { describe, expect, it } from 'vitest';
import { flip } from '../commands/flip';
import { doc } from '../commands/test-commands';
import type { ShapeDefinition } from '../shapes/types';
import { createDiagramStore } from './store';

/* A host's own shapes in the store, beside its layouts and kinds, where
   every command reads them. */

const STEP: ShapeDefinition = {
  name: 'custom:step',
  size: { w: 100, h: 50 },
  outline: (w, h) => `M0 0H${w}V${h}H0Z`,
  flips: false,
};
const SHAPES = [STEP];

const PAIR = doc({
  nodes: [
    { id: 's', x: 0, y: 0, w: 100, h: 50, shape: 'custom:step' },
    { id: 'a', x: 300, y: 0, w: 100, h: 50 },
  ],
  edges: [{ id: 'sa', from: 's', to: 'a', fromPort: 'right' }],
});

describe('a store given shapes', () => {
  it('holds them, and takes them again in place', () => {
    const store = createDiagramStore({ doc: PAIR, shapes: SHAPES });
    expect(store.getState().shapes).toBe(SHAPES);
    let heard = 0;
    store.subscribe(() => heard++);
    store.setLayouts({ shapes: SHAPES });
    expect(heard).toBe(0);
    store.setLayouts({});
    expect(heard).toBe(1);
    expect(store.getState().shapes).toBeUndefined();
    store.setLayouts({ shapes: SHAPES });
    expect(store.getState().shapes).toBe(SHAPES);
  });

  it('hands them to commands, so a flip leaves a shape that never mirrors unflagged', () => {
    const store = createDiagramStore({ doc: PAIR, shapes: SHAPES });
    store.run(flip, { ids: ['s', 'a'], axis: 'h' });
    const d = store.getState().doc;
    expect(d.nodes.find(n => n.id === 's')).not.toHaveProperty('flipX');
    expect(d.edges[0]?.fromPort).toBe('left');
    // Without them the store cannot tell, and the flag is written.
    const blind = createDiagramStore({ doc: PAIR });
    blind.run(flip, { ids: ['s', 'a'], axis: 'h' });
    expect(blind.getState().doc.nodes[0]).toMatchObject({ flipX: true });
  });
});
