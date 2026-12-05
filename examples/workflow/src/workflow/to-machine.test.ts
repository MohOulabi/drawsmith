import { describe, expect, it } from 'vitest';
import { largeWorkflow, sampleWorkflow } from './sample';
import { orderStepTypes } from './step-types';
import { toMachine as machineOf } from './to-machine';

const STEP_TYPES = orderStepTypes(false, {}, 6);
const toMachine = (doc: Parameters<typeof machineOf>[1], id?: string) =>
  machineOf(STEP_TYPES, doc, id);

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
            stepType: 'trigger',
            name: 'Order placed',
            settings: { event: 'order', source: 'Shop' },
          },
        },
        stock: {
          on: { yes: 'payment', no: 'restock' },
          meta: {
            stepType: 'condition',
            name: 'Stock check',
            settings: { question: 'Is it in stock?', chance: 70 },
          },
        },
        payment: {
          on: { done: 'shipped', failed: 'cancelled' },
          meta: {
            stepType: 'action',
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
            stepType: 'wait',
            name: 'Wait for stock',
            settings: { seconds: 2, reason: 'for the stock to arrive' },
          },
        },
        shipped: {
          type: 'final',
          meta: {
            stepType: 'end',
            name: 'Order shipped',
            settings: { outcome: 'success' },
          },
        },
        cancelled: {
          type: 'final',
          meta: {
            stepType: 'end',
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

  it('reads a line by the side its end is on, as the step types do', () => {
    const doc = sampleWorkflow('en');
    // From the payment's right side: its first out with room, which the
    // named lines leave none of, so its first out. From its left side,
    // where its in sits: no line at all.
    doc.edges = doc.edges.map(e =>
      e.id === 'payment-shipped' ? { ...e, fromPort: 'right' } : e
    );
    doc.edges.push({
      id: 'back',
      from: 'stock',
      fromPort: 'left',
      to: 'shipped',
      toPort: 'in',
    });
    const states = toMachine(doc).states;
    expect(states.payment?.on).toEqual({
      failed: 'cancelled',
      done: 'shipped',
    });
    expect(states.stock?.on).toEqual({ yes: 'payment', no: 'restock' });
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
