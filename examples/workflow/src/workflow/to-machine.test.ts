import { describe, expect, it } from 'vitest';
import { largeWorkflow, sampleWorkflow } from './sample';
import { toMachine } from './to-machine';

describe('toMachine', () => {
  it('translates the sample into states with a transition per output', () => {
    expect(toMachine(sampleWorkflow('en'), 'order')).toEqual({
      id: 'order',
      initial: 'placed',
      meta: { starts: ['placed'] },
      states: {
        placed: {
          on: { next: 'stock' },
          meta: {
            kind: 'trigger',
            name: 'Order placed',
            settings: { event: 'order', source: 'Shop' },
          },
        },
        stock: {
          on: { yes: 'payment', no: 'restock' },
          meta: {
            kind: 'condition',
            name: 'Stock check',
            settings: { question: 'Is it in stock?', chance: 70 },
          },
        },
        payment: {
          on: { done: 'shipped', failed: 'cancelled' },
          meta: {
            kind: 'action',
            name: 'Take payment',
            settings: {
              service: 'Payments',
              task: 'Charge the card',
              fails: 'sometimes',
            },
          },
        },
        restock: {
          on: { next: 'stock' },
          meta: {
            kind: 'wait',
            name: 'Wait for stock',
            settings: { seconds: 2, reason: 'for the stock to arrive' },
          },
        },
        shipped: {
          type: 'final',
          meta: {
            kind: 'end',
            name: 'Order shipped',
            settings: { outcome: 'success' },
          },
        },
        cancelled: {
          type: 'final',
          meta: {
            kind: 'end',
            name: 'Order cancelled',
            settings: { outcome: 'cancelled' },
          },
        },
      },
    });
  });

  it('keeps a loop as a loop, and the result is plain JSON', () => {
    const machine = toMachine(sampleWorkflow('ar'));
    // Out of stock: wait, then ask again.
    expect(machine.states.stock?.on?.no).toBe('restock');
    expect(machine.states.restock?.on?.next).toBe('stock');
    expect(JSON.parse(JSON.stringify(machine))).toEqual(machine);
  });

  it('passes over a step that is off, and names every trigger', () => {
    const doc = sampleWorkflow('en');
    for (const n of doc.nodes)
      if (n.id === 'payment') n.meta = { ...n.meta, off: true };
    expect(toMachine(doc).states.payment).toMatchObject({
      always: 'shipped',
    });
    expect(toMachine(doc).states.payment?.on).toBeUndefined();
    const large = toMachine(largeWorkflow(3, 4));
    expect(large.meta.starts).toEqual(['s0-0', 's1-0', 's2-0']);
    expect(large.initial).toBe('s0-0');
  });
});
