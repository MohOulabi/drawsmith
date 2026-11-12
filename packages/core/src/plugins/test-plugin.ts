/* A plugin as a host team would publish it: a service shape with a named
   port, a command that assigns an owner, and a rule that every service has
   one. Its only imports from the editing side are types, so loading it on a
   read-only page loads no editing code. */

import type { Command } from '../commands/types';
import type { DiagramNode } from '../model/types';
import type { EditorPlugin } from './commands';

const SERVICE = 'custom:acme/service';

function ownerOf(node: DiagramNode): unknown {
  return node.meta?.owner;
}

/** Arguments of the sample command. */
export interface AssignOwnerArgs {
  owner: string;
}

/** Sets `meta.owner` on every selected service. */
const assignOwner: Command<AssignOwnerArgs> = (ctx, args) => ({
  ops: ctx.doc.nodes
    .filter(n => n.shape === SERVICE && ctx.selection.includes(n.id))
    .map(n => ({
      op: 'update' as const,
      id: n.id,
      set: { meta: { ...n.meta, owner: args.owner } },
    })),
});

export const ACME: EditorPlugin = {
  name: 'acme',
  shapes: [
    {
      name: SERVICE,
      size: { w: 140, h: 70 },
      outline: (w, h) =>
        `M8,0 H${w - 8} L${w},${h / 2} L${w - 8},${h} H8 L0,${h / 2} Z`,
      ports: [{ name: 'health', x: 1, y: 0.5, dir: 'right' }],
    },
  ],
  commands: [
    {
      name: 'custom:acme/assign-owner',
      title: 'Assign owner',
      run: assignOwner,
    },
  ],
  rules: [
    {
      name: 'custom:acme/service-owner',
      check: doc =>
        doc.nodes.flatMap((n, i) =>
          n.shape === SERVICE && typeof ownerOf(n) !== 'string'
            ? [
                {
                  path: `nodes[${i}].meta.owner`,
                  code: 'acme/no-owner',
                  message: `Service ${n.id} has no owner.`,
                },
              ]
            : []
        ),
    },
  ],
};
