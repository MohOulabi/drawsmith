/*
 * A call flow: the library's sequence diagram made a kind of the host's
 * own, as a host makes one. It is laid out, drawn and edited as a
 * sequence diagram, because it starts from the library's kind and keeps
 * its layout, and it changes three things: the word of one menu row, a
 * command of its own with a key (Mod+E answers the selected message with
 * a reply), and the handle at the end of a lifeline's tail, which it
 * takes out, so a call flow's tails are as long as the calls in them.
 *
 * A document of the kind is a call flow whole; a group whose rule names
 * it holds one on a free canvas, beside anything else, a plain sequence
 * diagram among them.
 */

import { type DiagramDoc, defineKind } from '@drawsmith/core';
import {
  addMessage,
  type KindCommand,
  type KindTypes,
} from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';

/** Adds a reply to the selected message: from the lifeline it went to,
 *  back to the one it came from, right after it in time. */
const reply: KindCommand<unknown> = {
  needs: ['connect'],
  run(ctx) {
    const { unit } = ctx;
    const asked = unit.selection.map(id => unit.edge(id)).find(e => e);
    if (asked?.variant !== 'message') return { ops: [] };
    const messages = unit.edges.filter(e => e.variant === 'message');
    return addMessage(ctx, {
      from: asked.to,
      to: asked.from,
      index: messages.indexOf(asked) + 1,
      edge: { label: 'answer', messageType: 'return' },
    });
  },
};

export const callFlow = defineKind<KindTypes>({
  extends: sequence,
  name: 'custom:call-flow',
  label: 'Call flow',
  words: {
    // The one word it changes: the menu row that tidies a whole diagram.
    tidyAll: 'Tidy up the call flow',
    reply: 'Answer the message',
  },
  commands: { reply },
  keys: { 'Mod+E': 'reply' },
  // The library's handles, less the one at the end of a lifeline's tail.
  handles: (ctx, thing) =>
    (sequence.handles?.(ctx, thing) ?? []).filter(h => h.name !== 'tail'),
});

/** A call flow on its own: a document of the kind. */
export const CALL: DiagramDoc = {
  version: 1,
  kind: 'custom:call-flow',
  nodes: [
    { id: 'caller', label: 'Caller', shape: 'lifeline' },
    { id: 'switch', label: 'Switch', shape: 'lifeline' },
    { id: 'callee', label: 'Callee', shape: 'lifeline' },
  ],
  edges: [
    {
      id: 'dial',
      from: 'caller',
      to: 'switch',
      label: 'dial',
      variant: 'message',
    },
    {
      id: 'ring',
      from: 'switch',
      to: 'callee',
      label: 'ring',
      variant: 'message',
    },
    {
      id: 'pick',
      from: 'callee',
      to: 'caller',
      label: 'pick up',
      variant: 'message',
    },
  ],
};

/** A free canvas holding the call flow beside a plain sequence diagram,
 *  each one region: what the page opens. */
export const CANVAS: DiagramDoc = {
  version: 1,
  kind: 'free',
  groups: [
    {
      id: 'calls',
      frame: false,
      x: 0,
      y: 0,
      layout: { name: 'custom:call-flow' },
    },
    { id: 'order', frame: false, x: 0, y: 360, layout: { name: 'sequence' } },
  ],
  nodes: [
    ...CALL.nodes.map(n => ({ ...n, group: 'calls' })),
    { id: 'shop', label: 'Shop', shape: 'lifeline', group: 'order' },
    { id: 'stock', label: 'Stock', shape: 'lifeline', group: 'order' },
  ],
  edges: [
    ...CALL.edges,
    {
      id: 'check',
      from: 'shop',
      to: 'stock',
      label: 'check stock',
      variant: 'message',
    },
  ],
};
