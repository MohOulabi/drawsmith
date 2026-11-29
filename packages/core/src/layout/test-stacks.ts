/* Test support: documents whose groups stack their members, for the seat's
   tests and the drawing determinism bundle. Nothing in the package entry
   imports this. */

import type { DiagramDoc, DiagramNode } from '../model/types';

function card(id: string, group: string, label: string): DiagramNode {
  return { id, label, shape: 'rect', w: 240, group };
}

/** A board: columns stacking their cards down, in a group that stacks the
 *  columns across. One column is empty, one has a title wider than its
 *  cards, one holds a hidden card and a backdrop, and one card has a
 *  stale place the seat ignores. */
export function stackedBoard(direction?: DiagramDoc['direction']): DiagramDoc {
  return {
    version: 1,
    ...(direction ? { direction } : {}),
    nodes: [
      card('todo-1', 'todo', 'Write the brief'),
      card('todo-2', 'todo', 'Sketch the first screens\nand the empty states'),
      { ...card('todo-3', 'todo', 'Stale place'), x: 900, y: 900 },
      card('doing-1', 'doing', 'Build the board'),
      { ...card('doing-2', 'doing', 'Hidden card'), hidden: true },
      {
        id: 'doing-bg',
        label: 'Backdrop',
        backdrop: true,
        x: -400,
        y: -200,
        w: 120,
        h: 80,
        group: 'doing',
      },
      card('doing-3', 'doing', 'Review'),
      card('done-1', 'done', 'Ship it'),
    ],
    edges: [],
    groups: [
      {
        id: 'board',
        frame: false,
        layout: { name: 'stack', axis: 'across', gap: 32 },
      },
      { id: 'todo', label: 'To do', group: 'board', layout: { name: 'stack' } },
      {
        id: 'doing',
        label: 'In progress',
        group: 'board',
        layout: { name: 'stack' },
      },
      {
        id: 'done',
        label: 'Done, with a title far wider than any card in it',
        group: 'board',
        layout: { name: 'stack', gap: 4 },
      },
      {
        id: 'later',
        label: 'Later',
        group: 'board',
        layout: { name: 'stack' },
      },
    ],
  };
}

/** Stacks beside other things: two outermost stacks without bounds, one
 *  with bounds that say only where it stands, a plain frame that is a
 *  member and moves as one block, and a placed node in no stack. */
export function stacksAround(): DiagramDoc {
  return {
    version: 1,
    nodes: [
      { id: 'loose', label: 'Loose', x: 0, y: 400 },
      { id: 'a1', label: 'One', group: 'a' },
      { id: 'a2', label: 'Two', group: 'a' },
      { id: 'b1', label: 'Three', group: 'b' },
      { id: 'c1', label: 'Four', group: 'c' },
      { id: 'p1', label: 'In a block', x: 500, y: 500, group: 'plain' },
      { id: 'p2', label: 'Beside it', x: 640, y: 520, group: 'plain' },
    ],
    edges: [],
    groups: [
      { id: 'a', label: 'First', layout: { name: 'stack', gap: 8 } },
      { id: 'b', label: 'Second', layout: { name: 'stack', axis: 'across' } },
      {
        id: 'c',
        label: 'Where it stands',
        x: 1200,
        y: 40,
        w: 10,
        h: 10,
        layout: { name: 'stack' },
      },
      { id: 'plain', label: 'A block', group: 'b' },
    ],
  };
}
