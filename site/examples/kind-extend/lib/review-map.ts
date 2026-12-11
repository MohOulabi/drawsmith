import { type DiagramNode, defineKind } from '@drawsmith/core';
import type { KindCommand, KindTypes, Op } from '@drawsmith/core/edit';
import { mindMap } from '@drawsmith/core/kinds';

/** Whether a topic is decided: its `meta.decided`. */
function isDecided(node: DiagramNode): boolean {
  return node.meta?.decided === true;
}

// [!mark command:23]
/** Marks the selected topics decided, drawn in teal, or open again. */
const setDecided: KindCommand<{ readonly value: boolean }> = {
  run(ctx, args) {
    const ops: Op[] = [];
    for (const id of ctx.unit.selection) {
      const node = ctx.unit.node(id);
      if (!node || isDecided(node) === args.value) continue;
      ops.push(
        args.value
          ? {
              op: 'update',
              id,
              set: {
                meta: { ...node.meta, decided: true },
                // [!note Written on the topic itself, so a saved picture shows it too.]
                style: { ...node.style, color: 'teal' },
              },
            }
          : { op: 'update', id, unset: ['meta.decided', 'style.color'] }
      );
    }
    return { ops };
  },
};

/** The library's mind map, with a way to mark a topic decided. */
export const reviewMap = defineKind<KindTypes>({
  // [!mark extends:2] [!note A name of your own: a document says kind custom:review-map to be one.]
  extends: mindMap,
  name: 'custom:review-map',
  // [!mark words:7] [!note Words are merged by key: the mind map keeps its own, and keysHelp is replaced.]
  words: {
    setDecided: 'Mark decided',
    reopen: 'Open again',
    decided: 'Decided',
    keysHelp:
      'Mind map. Tab adds a child, Enter a sibling, Alt and D marks a topic decided. To leave the map, press Escape, then Tab.',
  },
  // [!mark commands:1]
  commands: { setDecided },
  // [!mark keys:4] [!note Keys are merged by chord. Space is given as null, which takes folding off that key.]
  keys: {
    'Alt+D': { command: 'setDecided', args: { value: true } },
    Space: null,
  },
  // [!mark menu:5] [!note A menu is replaced whole, so the mind map's own rows, if it had any, would be spread in first.]
  menu: [
    ...(mindMap.menu ?? []),
    { command: 'setDecided', args: { value: true } },
    { command: 'setDecided', args: { value: false }, label: 'reopen' },
  ],
  // [!mark panel:12]
  panel: [
    ...(mindMap.panel ?? []),
    {
      field: 'decided',
      type: 'switch',
      read: (element, unit) => {
        const node = unit.node(element.id);
        return node ? isDecided(node) : undefined;
      },
      command: 'setDecided',
    },
  ],
});
