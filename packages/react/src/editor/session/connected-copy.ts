// The connected copy: a click on a node's connection point adds a copy of
// the node beyond that side, connected to it, and while the pointer is on
// a point a ghost shows where the copy would go. It is an ordinary
// extension, off unless a host passes it in `extensions`, and it uses only
// what every extension is given: it listens for clicks on points and
// answers each by performing `addConnectedNode`, as a key bound to it
// would (the new node selected, its field opened, the view gliding to it,
// `canConnect` asked and a refusal said).

import type { EditorExtension } from './extension';

/** Adds a connected copy of a node when one of its connection points is
 *  clicked, with a ghost of where it would go while the pointer is on a
 *  point. Pass it in `extensions` to turn it on. */
export const connectedCopy: EditorExtension = (_element, _store, ctx) =>
  ctx.onPortClick(
    click => {
      ctx.perform({
        type: 'command',
        name: 'addConnectedNode',
        args: {
          id: click.from.id,
          side: click.side,
          fromPort: click.from.port,
        },
      });
    },
    { ghost: true }
  );
