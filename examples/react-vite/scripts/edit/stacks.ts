// A board of stacks: a group that is not drawn stacking three frames
// across, each stacking its cards down, with no place on any of them.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/stacks.ts                  (from examples/react-vite)
//   bun scripts/edit/stacks.ts --engine webkit

import { join } from 'node:path';
import { CTRL, type Finger } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, DiagramGroup, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const BOARD = (await Bun.file(
  join(import.meta.dir, 'stacks.json')
).json()) as DiagramDoc;

const COLUMNS: Record<string, string[]> = {
  todo: ['t1', 't2', 't3'],
  doing: ['d1', 'd2'],
  done: ['n1', 'n2', 'n3'],
};

/** A board of stacks drawn as columns, and a card's text that grows. */
export async function run(page: EditPage): Promise<void> {
  const {
    errors,
    browser,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    state,
    geometry,
    toScreen,
    mouse,
    key,
    check,
  } = page;

  console.log('\na board of stacks');
  {
    const errorsBefore = errors.length;
    await evaluate(`${STORE()}.load(${JSON.stringify(BOARD)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.groups.length === 3`
    );
    await evaluate(`${ED()}.viewport.set({ x: 40, y: 40, zoom: 1 })`);
    await settle();
    const read = async () => JSON.parse(await doc()) as DiagramDoc;
    const boxes = async (): Promise<Map<string, Rect>> => {
      const g = await geometry();
      return new Map<string, Rect>([
        ...g.nodes.map(n => [n.id, n] as const),
        ...g.groups.map(n => [n.id, n] as const),
      ]);
    };
    const placed = async () =>
      (await read()).nodes
        .filter(n => n.x !== undefined || n.y !== undefined)
        .map(n => n.id);

    // Drawn as columns: each card under the one before it in its column,
    // the columns side by side in order with their tops level.
    const b = await boxes();
    const columns = Object.entries(COLUMNS);
    const inColumns = columns.every(([column, cards]) => {
      const f = b.get(column);
      return cards.every((id, i) => {
        const c = b.get(id);
        const before = i > 0 ? b.get(cards[i - 1] as string) : undefined;
        return (
          !!f &&
          !!c &&
          c.x > f.x &&
          c.x + c.w < f.x + f.w &&
          c.y > f.y &&
          c.y + c.h < f.y + f.h &&
          (!before || (c.x === before.x && c.y === before.y + before.h + 16))
        );
      });
    });
    const frames = columns.map(([column]) => b.get(column) as Rect);
    const inRow = frames.every(
      (f, i) =>
        i === 0 ||
        (f.y === frames[0]?.y &&
          f.x === (frames[i - 1] as Rect).x + (frames[i - 1] as Rect).w + 32)
    );
    check(
      'a board of stacks draws as columns of cards, side by side in order',
      inColumns && inRow,
      JSON.stringify([...b.entries()])
    );
    check(
      'loading it writes no place into any member and leaves no undo step',
      (await placed()).length === 0 && !(await state()).canUndo,
      `${(await placed()).join()} canUndo ${(await state()).canUndo}`
    );
    await shot('stacks-1-board');

    // A card whose text grows moves the cards below it, and no others.
    const was = await boxes();
    const at = was.get('t1') as Rect;
    const centre = await toScreen({ x: at.x + at.w / 2, y: at.y + at.h / 2 });
    const doubleClick = async (p: Point) => {
      await mouse('mouseMoved', p);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await mouse(type, p, 0, false, { clickCount });
      await settle();
    };
    await doubleClick(centre);
    await need("!!document.querySelector('.drawsmith-text-field')");
    await browser.insertText(
      'Write the brief, read it again, send it to everyone who asked for it, and then wait a day for what they say back'
    );
    await settle();
    await key('Enter', 'Enter', 13);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.find(n => n.id === 't1').h > ${at.h}`
    );
    await settle();
    const grown = await boxes();
    const grew = (grown.get('t1') as Rect).h - at.h;
    const below = ['t2', 't3'].every(
      id => (grown.get(id) as Rect).y === (was.get(id) as Rect).y + grew
    );
    const others = [...COLUMNS.doing, ...COLUMNS.done].every(
      id => JSON.stringify(grown.get(id)) === JSON.stringify(was.get(id))
    );
    check(
      'a card whose text grows moves the cards below it in its column, and only those',
      grew > 0 && below && others,
      `grew ${grew}`
    );
    check(
      'the edit writes the text and no place, as one undo step',
      (await read()).nodes
        .find(n => n.id === 't1')
        ?.label?.startsWith('Write the brief, read it again') === true &&
        (await placed()).length === 0 &&
        (await state()).canUndo
    );
    await shot('stacks-2-grown');

    await evaluate(`${STORE()}.undo()`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.find(n => n.id === 't1').h === ${at.h}`
    );
    await settle();
    const back = await boxes();
    check(
      'undo puts the text and the cards back',
      JSON.stringify(await read()) === JSON.stringify(BOARD) &&
        ['t1', 't2', 't3'].every(
          id => JSON.stringify(back.get(id)) === JSON.stringify(was.get(id))
        ) &&
        !(await state()).canUndo &&
        (await state()).canRedo
    );
    await evaluate(`${STORE()}.redo()`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.find(n => n.id === 't1').h > ${at.h}`
    );
    await settle();
    const again = await boxes();
    check(
      'and redo brings the longer text and the moved cards back',
      ['t1', 't2', 't3'].every(
        id => JSON.stringify(again.get(id)) === JSON.stringify(grown.get(id))
      ) &&
        (await placed()).length === 0 &&
        (await state()).canUndo
    );
    check(
      'nothing was logged while drawing and editing a board of stacks',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }
  await dragging(page);
  await adding(page);
}

/** A board of `columns` columns of `cards` cards each. */
function bigBoard(columns: number, cards: number): DiagramDoc {
  const groups: NonNullable<DiagramDoc['groups']> = [
    {
      id: 'board',
      frame: false,
      layout: { name: 'stack', axis: 'across', gap: 32 },
    },
  ];
  const nodes: DiagramDoc['nodes'] = [];
  for (let c = 0; c < columns; c++) {
    groups.push({
      id: `col${c}`,
      label: `Column ${c + 1}`,
      group: 'board',
      layout: { name: 'stack' },
    });
    for (let i = 0; i < cards; i++)
      nodes.push({
        id: `c${c}-${i}`,
        label: `Card ${i + 1} of column ${c + 1}`,
        w: 240,
        group: `col${c}`,
      });
  }
  return { version: 1, groups, nodes, edges: [] };
}

/** Dragging the members of stacks: cards and columns. */
async function dragging(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    state,
    geometry,
    toScreen,
    mouse,
    drag,
    key,
    check,
  } = page;
  console.log('\ndragging in a board of stacks');
  const errorsBefore = errors.length;
  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const boxes = async (): Promise<Map<string, Rect>> => {
    const g = await geometry();
    return new Map<string, Rect>([
      ...g.nodes.map(n => [n.id, n] as const),
      ...g.groups.map(n => [n.id, n] as const),
    ]);
  };
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${d.nodes.length} && ${ED()}.getGeometry()?.nodes.every(n => ${JSON.stringify(d.nodes.map(n => n.id))}.includes(n.id))`
    );
    await evaluate(`${ED()}.viewport.set({ x: 40, y: 40, zoom: 1 })`);
    await settle();
  };
  /** The cards of a column, in their turns. */
  const column = async (id: string) =>
    (await read()).nodes.filter(n => n.group === id).map(n => n.id);
  const columns = async () => ((await read()).groups ?? []).map(g => g.id);
  const placed = async () =>
    (await read()).nodes
      .filter(
        n => n.group !== undefined && (n.x !== undefined || n.y !== undefined)
      )
      .map(n => n.id);
  const middle = async (id: string, dy = 0): Promise<Point> => {
    const b = (await boxes()).get(id) as Rect;
    return toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 + dy });
  };
  /** A point on a column's title, which a press there takes the column by. */
  const title = async (id: string): Promise<Point> => {
    const b = (await boxes()).get(id) as Rect;
    return toScreen({ x: b.x + 24, y: b.y + 12 });
  };
  const version = () => evaluate<number>(`${STORE()}.getState().version`);
  const undo = async () => {
    const v = await version();
    await evaluate(`${STORE()}.undo()`);
    await need(`${STORE()}.getState().version !== ${v}`);
    await settle();
    await settle();
  };
  const redo = async () => {
    const v = await version();
    await evaluate(`${STORE()}.redo()`);
    await need(`${STORE()}.getState().version !== ${v}`);
    await settle();
    await settle();
  };
  const overlay = () =>
    evaluate<{
      ghost: { box: Rect } | null;
      drop: { id: string } | null;
      insert: { from: Point; to: Point } | null;
      guides: unknown[];
    }>(
      `JSON.parse(JSON.stringify((() => { const o = ${ED()}.getOverlay(); return { ghost: o.ghost, drop: o.drop, insert: o.insert, guides: o.guides }; })()))`
    );

  await load(BOARD);
  const start = JSON.stringify(await read());

  // A card to the foot of its own column, with the drag in progress shown.
  {
    const was = await boxes();
    const t3 = was.get('t3') as Rect;
    const to = await toScreen({ x: t3.x + t3.w / 2, y: t3.y + t3.h - 4 });
    await drag(await middle('t1'), to, 8, { hold: true });
    const o = await overlay();
    const gapY = t3.y + t3.h + 8;
    check(
      'a card dragged shows its ghost, outlines its column and draws the gap after the last card, snapping to nothing',
      o.ghost !== null &&
        o.drop?.id === 'todo' &&
        o.insert !== null &&
        Math.abs(o.insert.from.y - gapY) < 1 &&
        o.guides.length === 0,
      JSON.stringify(o)
    );
    check(
      'and the document does not change while it is dragged',
      JSON.stringify(await read()) === start
    );
    await shot('stacks-3-drag-in-column');
    await mouse('mouseReleased', to);
    await settle();
    await need(
      `${ED()}.getGeometry().nodes.find(n => n.id === 't2').y === ${(was.get('t1') as Rect).y}`
    );
    await settle();
    const now = await boxes();
    check(
      'let go, the card takes the last turn in its column and the cards close up, with no place written',
      JSON.stringify(await column('todo')) ===
        JSON.stringify(['t2', 't3', 't1']) &&
        (now.get('t2') as Rect).y === (was.get('t1') as Rect).y &&
        (await placed()).length === 0 &&
        (await state()).canUndo,
      `${await column('todo')}`
    );
    await shot('stacks-4-reordered');
    await undo();
    const back = await boxes();
    check(
      'undo gives the card its first turn back, in one step',
      JSON.stringify(await read()) === start &&
        JSON.stringify(back.get('t1')) === JSON.stringify(was.get('t1')) &&
        !(await state()).canUndo
    );
    await redo();
    check(
      'and redo moves it to the foot again',
      JSON.stringify(await column('todo')) ===
        JSON.stringify(['t2', 't3', 't1'])
    );
    await undo();
  }

  // A card into another column, between two cards.
  {
    const b = await boxes();
    const d1 = b.get('d1') as Rect;
    const d2 = b.get('d2') as Rect;
    const to = await toScreen({ x: d1.x + 40, y: (d1.y + d1.h + d2.y) / 2 });
    await drag(await middle('t2'), to, 10, { hold: true });
    const o = await overlay();
    await shot('stacks-5-drag-across-columns');
    await mouse('mouseReleased', to);
    await settle();
    await need(
      `${ED()}.getGeometry().nodes.find(n => n.id === 't2').x > ${(b.get('t2') as Rect).x + 100}`
    );
    await settle();
    const now = await boxes();
    check(
      'a card dropped between two cards of another column goes between them, and both columns close up or open',
      o.drop?.id === 'doing' &&
        JSON.stringify(await column('doing')) ===
          JSON.stringify(['d1', 't2', 'd2']) &&
        JSON.stringify(await column('todo')) === JSON.stringify(['t1', 't3']) &&
        (now.get('t3') as Rect).y === (b.get('t2') as Rect).y &&
        (now.get('d2') as Rect).y > (b.get('d2') as Rect).y &&
        (await placed()).length === 0,
      `${await column('doing')} ${JSON.stringify(o.drop)}`
    );
    await undo();
    await redo();
    check(
      'undo and redo take it back to its column and over again',
      JSON.stringify(await column('doing')) ===
        JSON.stringify(['d1', 't2', 'd2'])
    );
    await undo();
    check(
      'and undo again leaves the board as it was',
      JSON.stringify(await read()) === start
    );
  }

  // A column among the columns, by its title.
  {
    const b = await boxes();
    const done = b.get('done') as Rect;
    const to = await toScreen({ x: done.x + done.w - 10, y: done.y + 40 });
    await drag(await title('todo'), to, 10, { hold: true });
    const o = await overlay();
    await shot('stacks-6-drag-column');
    await mouse('mouseReleased', to);
    await settle();
    await need(
      `${ED()}.getGeometry().groups.find(g => g.id === 'todo').x > ${done.x - 1}`
    );
    await settle();
    const now = await boxes();
    check(
      'a column dragged by its title past the last column goes last, the gap drawn upright in the board',
      o.drop?.id === 'board' &&
        o.insert !== null &&
        o.insert.from.x === o.insert.to.x &&
        JSON.stringify(await columns()) ===
          JSON.stringify(['board', 'doing', 'done', 'todo']) &&
        (now.get('doing') as Rect).x === (b.get('todo') as Rect).x &&
        JSON.stringify(await column('todo')) ===
          JSON.stringify(['t1', 't2', 't3']),
      `${await columns()} ${JSON.stringify(o)}`
    );
    await undo();
    await redo();
    check(
      'undo and redo put the column back and move it again',
      JSON.stringify(await columns()) ===
        JSON.stringify(['board', 'doing', 'done', 'todo'])
    );
    await undo();
  }

  // Out onto the canvas, and back in by an ordinary move.
  {
    const b = await boxes();
    const bottom = Math.max(
      ...['todo', 'doing', 'done'].map(id => {
        const r = b.get(id) as Rect;
        return r.y + r.h;
      })
    );
    const n3 = b.get('n3') as Rect;
    const outAt = { x: n3.x + n3.w / 2, y: bottom + 120 };
    const to = await toScreen(outAt);
    await drag(await middle('n3'), to, 10, { hold: true });
    const o = await overlay();
    await mouse('mouseReleased', to);
    await settle();
    await need(
      `!${STORE()}.getState().doc.nodes.find(n => n.id === 'n3').group`
    );
    await settle();
    const n = (await read()).nodes.find(x => x.id === 'n3');
    check(
      'a card dropped outside the board leaves its column and keeps the place it was let go at',
      o.drop === null &&
        n?.group === undefined &&
        n?.x === Math.round(n3.x) &&
        n?.y === Math.round(n3.y + outAt.y - (n3.y + n3.h / 2)),
      JSON.stringify(n)
    );
    await shot('stacks-7-out-on-canvas');
    // The ordinary move gesture brings it back between d1 and d2.
    const now = await boxes();
    const d1 = now.get('d1') as Rect;
    const d2 = now.get('d2') as Rect;
    const into = await toScreen({ x: d1.x + 40, y: (d1.y + d1.h + d2.y) / 2 });
    await drag(await middle('n3'), into, 12, { hold: true });
    const moving = await overlay();
    await shot('stacks-8-in-from-canvas');
    await mouse('mouseReleased', into);
    await settle();
    await need(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'n3').group === 'doing'`
    );
    await settle();
    const m = (await read()).nodes.find(x => x.id === 'n3');
    check(
      'a node moved from the canvas onto a column joins it at the gap under the pointer, with no place',
      moving.drop?.id === 'doing' &&
        moving.insert !== null &&
        JSON.stringify(await column('doing')) ===
          JSON.stringify(['d1', 'n3', 'd2']) &&
        m?.x === undefined &&
        m?.y === undefined,
      `${await column('doing')} ${JSON.stringify(moving.drop)}`
    );
    await undo();
    await undo();
    check(
      'two undos give the card its column and turn back',
      JSON.stringify(await read()) === start
    );
    await redo();
    await redo();
    check(
      'and two redos bring it through the canvas into the other column again',
      JSON.stringify(await column('doing')) ===
        JSON.stringify(['d1', 'n3', 'd2'])
    );
    await undo();
    await undo();
  }

  // A column out of the board: a free column that still stacks its cards,
  // dragged and nudged like any frame, and taken back in.
  {
    const b = await boxes();
    const todo = b.get('todo') as Rect;
    const tall = b.get('done') as Rect;
    // Under To do, where nothing is drawn, though still inside the box of
    // the board, which Done makes taller.
    const outAt = {
      x: todo.x + 24,
      y: Math.round((todo.y + todo.h + tall.y + tall.h) / 2),
    };
    await drag(await title('todo'), await toScreen(outAt), 10);
    await need(
      `!${STORE()}.getState().doc.groups.find(g => g.id === 'todo').group`
    );
    await settle();
    const col = async () =>
      (await read()).groups?.find(g => g.id === 'todo') as DiagramGroup;
    const drawn = async () => (await boxes()).get('todo') as Rect;
    const out = await col();
    const outBox = await drawn();
    check(
      "a column let go on open canvas under itself, inside the board's box beside a taller column, leaves the board as a free column with bounds where it was let go, still stacking its cards",
      out.group === undefined &&
        out.x === Math.round(todo.x) &&
        out.y === Math.round(todo.y + outAt.y - (todo.y + 12)) &&
        out.w !== undefined &&
        JSON.stringify(out.layout) === '{"name":"stack"}' &&
        outBox.x === out.x &&
        outBox.y === out.y &&
        JSON.stringify(await column('todo')) ===
          JSON.stringify(['t1', 't2', 't3']) &&
        (await placed()).length === 0,
      `${JSON.stringify(out)} ${JSON.stringify(outBox)}`
    );
    await shot('stacks-8a-column-out');
    // Dragged twice by its title: its corner moves, its cards with it.
    const steps: { x: number; y: number }[] = [];
    for (const by of [
      { x: 120, y: 40 },
      { x: -60, y: 30 },
    ]) {
      const was = await drawn();
      const card = (await boxes()).get('t1') as Rect;
      const from = await title('todo');
      await drag(from, { x: from.x + by.x, y: from.y + by.y }, 10);
      await need(
        `${STORE()}.getState().doc.groups.find(g => g.id === 'todo').x === ${was.x + by.x}`
      );
      await settle();
      const now = await drawn();
      const nowCard = (await boxes()).get('t1') as Rect;
      steps.push(by);
      check(
        `the free column dragged by its title moves by ${by.x}, ${by.y} with its cards, no card given a place`,
        now.x === was.x + by.x &&
          now.y === was.y + by.y &&
          nowCard.x === card.x + by.x &&
          nowCard.y === card.y + by.y &&
          (await placed()).length === 0,
        `${JSON.stringify(now)} ${JSON.stringify(nowCard)}`
      );
    }
    // Nudged with an arrow key.
    await evaluate(`${STORE()}.select(['todo'])`);
    await evaluate(`${ED()}.focus()`);
    const before = await drawn();
    await key('ArrowRight', 'ArrowRight', 39);
    await need(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'todo').x === ${before.x + 1}`
    );
    await settle();
    await need(
      `${ED()}.getGeometry().groups.find(g => g.id === 'todo').x === ${before.x + 1}`
    );
    await shot('stacks-8b-column-moved');
    // The run of nudges ends as one undo step once the keys rest.
    await Bun.sleep(800);
    const moved = JSON.stringify(await read());
    // Each step undone and done again: nudge, the two drags, the drop.
    const corners: string[] = [];
    for (let i = 0; i < 4; i++) {
      await undo();
      corners.push(JSON.stringify((await drawn()) ?? null));
    }
    const undone = JSON.stringify(await read()) === start;
    for (let i = 0; i < 4; i++) await redo();
    check(
      'undo takes back the nudge, both drags and the drop one by one, and redo does them again',
      undone &&
        new Set(corners).size === 4 &&
        JSON.stringify(await read()) === moved &&
        (await drawn()).x === before.x + 1,
      corners.join(' ')
    );
    // Back onto the board past the last column: it joins it there.
    const done = (await boxes()).get('done') as Rect;
    const into = await toScreen({ x: done.x + done.w - 10, y: done.y + 40 });
    await drag(await title('todo'), into, 12, { hold: true });
    const o = await overlay();
    await mouse('mouseReleased', into);
    await settle();
    await need(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'todo').group === 'board'`
    );
    await settle();
    const back = await col();
    check(
      'the free column dragged back onto the board joins it at the gap under the pointer and loses its bounds',
      o.drop?.id === 'board' &&
        o.insert !== null &&
        JSON.stringify(await columns()) ===
          JSON.stringify(['board', 'doing', 'done', 'todo']) &&
        back.x === undefined &&
        back.w === undefined &&
        (await drawn()).x > done.x,
      `${await columns()} ${JSON.stringify(back)} ${JSON.stringify(o.drop)}`
    );
    for (let i = 0; i < 5; i++) await undo();
    check(
      'and five undos give the board back as it was',
      JSON.stringify(await read()) === start
    );
  }

  // The whole board, which is not drawn and has no body to press: once
  // it is the selection, a drag on any column or card moves it by its
  // corner; a press on a column with the board not selected drags the
  // column, as before.
  {
    const b = await boxes();
    const board = async () =>
      (await read()).groups?.find(g => g.id === 'board') as DiagramGroup;
    const selection = () =>
      evaluate<string[]>(`${STORE()}.getState().selection`);
    // Select all, by its chord, selects the board as one: it is the one
    // element at the top of the document.
    const MOD = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    await evaluate(`${ED()}.focus()`);
    await key('a', 'KeyA', 65, MOD);
    const all = await selection();
    // A drag on Doing's title, then one on a card of To do.
    const by = { x: 90, y: 60 };
    const from = await title('doing');
    await drag(from, { x: from.x + by.x, y: from.y + by.y }, 10);
    await need(`${STORE()}.getState().doc.groups[0].x !== undefined`);
    await settle();
    const corner = await board();
    const moved = await boxes();
    const card = await middle('t2');
    await drag(card, { x: card.x - 30, y: card.y + 20 }, 10);
    await need(
      `${STORE()}.getState().doc.groups[0].x === ${(corner.x as number) - 30}`
    );
    await settle();
    const twice = await boxes();
    const shifted = (
      id: string,
      from: Map<string, Rect>,
      dx: number,
      dy: number
    ) =>
      (twice.get(id) as Rect).x === (from.get(id) as Rect).x + dx &&
      (twice.get(id) as Rect).y === (from.get(id) as Rect).y + dy;
    check(
      'with the board selected by Select all, a drag on a column title and then on a card moves the whole board by its corner, every column and card with it, none given a place',
      JSON.stringify(all) === JSON.stringify(['board']) &&
        (moved.get('doing') as Rect).x === (b.get('doing') as Rect).x + by.x &&
        (moved.get('doing') as Rect).y === (b.get('doing') as Rect).y + by.y &&
        ['todo', 'doing', 'done', 't1', 'd2', 'n3'].every(id =>
          shifted(id, moved, -30, 20)
        ) &&
        JSON.stringify(await columns()) ===
          JSON.stringify(['board', 'todo', 'doing', 'done']) &&
        JSON.stringify(await column('todo')) ===
          JSON.stringify(['t1', 't2', 't3']) &&
        (await placed()).length === 0 &&
        JSON.stringify(await selection()) === JSON.stringify(['board']),
      `${JSON.stringify(all)} ${JSON.stringify(corner)} ${JSON.stringify(await board())}`
    );
    await shot('stacks-8c-board-moved');
    await undo();
    const once = JSON.stringify(await boxes().then(m => m.get('t1')));
    await undo();
    const back = JSON.stringify(await read()) === start;
    await redo();
    await redo();
    check(
      'undo takes the two moves back one at a time to the board as it was, and redo does them again',
      once === JSON.stringify(moved.get('t1')) &&
        back &&
        JSON.stringify((await boxes()).get('t1')) ===
          JSON.stringify(twice.get('t1'))
    );
    for (let i = 0; i < 2; i++) await undo();
    // Selected as the element list selects it, then a column with the
    // board not selected: the column alone moves.
    await evaluate(`${STORE()}.select(['board'])`);
    const t = await title('todo');
    await drag(t, { x: t.x + 40, y: t.y + 30 }, 10);
    await need(`${STORE()}.getState().doc.groups[0].x !== undefined`);
    await settle();
    const listed = (await boxes()).get('todo') as Rect;
    await undo();
    await evaluate(`${STORE()}.select(['t1'])`);
    const done = (await boxes()).get('done') as Rect;
    const into = await toScreen({ x: done.x + done.w - 10, y: done.y + 40 });
    await drag(await title('todo'), into, 12);
    await need(
      `${STORE()}.getState().doc.groups.findIndex(g => g.id === 'todo') === 3`
    );
    await settle();
    check(
      'selected as the element list selects it, the board moves by a column too, and with a card selected instead a column is dragged alone to another turn',
      listed.x === (b.get('todo') as Rect).x + 40 &&
        listed.y === (b.get('todo') as Rect).y + 30 &&
        JSON.stringify(await columns()) ===
          JSON.stringify(['board', 'doing', 'done', 'todo']) &&
        (await board()).x === undefined,
      `${JSON.stringify(listed)} ${await columns()}`
    );
    await undo();
    check(
      'and undo gives the board back as it was',
      JSON.stringify(await read()) === start
    );
  }

  // Several selected cards together.
  {
    await evaluate(`${STORE()}.select(['t3', 't1'])`);
    await settle();
    const b = await boxes();
    const n1 = b.get('n1') as Rect;
    const to = await toScreen({ x: n1.x + 40, y: n1.y + 4 });
    await drag(await middle('t3'), to, 10);
    await need(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 't1').group === 'done'`
    );
    check(
      'two selected cards dragged together land at the top of another column in their document order',
      JSON.stringify(await column('done')) ===
        JSON.stringify(['t1', 't3', 'n1', 'n2', 'n3']) &&
        JSON.stringify(await column('todo')) === JSON.stringify(['t2']),
      `${await column('done')}`
    );
    await undo();
    check('one undo takes both back', JSON.stringify(await read()) === start);
  }

  // Escape, and what is locked.
  {
    const to = await middle('d2');
    await drag(await middle('t1'), to, 8, { hold: true });
    await key('Escape', 'Escape', 27);
    const o = await overlay();
    await mouse('mouseReleased', to);
    await settle();
    check(
      'Escape takes a drag back: nothing drawn over the board and nothing changed',
      o.ghost === null && JSON.stringify(await read()) === start
    );
    const locked: DiagramDoc = {
      ...BOARD,
      groups: BOARD.groups?.map(g =>
        g.id === 'done' ? { ...g, locked: true } : g
      ),
      nodes: BOARD.nodes.map(n => (n.id === 't1' ? { ...n, locked: true } : n)),
    };
    await load(locked);
    const lockedStart = JSON.stringify(await read());
    await drag(await middle('t1'), await middle('d2'), 8);
    await drag(await middle('t2'), await middle('n2'), 8, { hold: true });
    const over = await overlay();
    await mouse('mouseReleased', await middle('n2'));
    await settle();
    check(
      'a locked card does not move, and a locked column takes no card',
      over.drop === null && JSON.stringify(await read()) === lockedStart,
      JSON.stringify(over)
    );
    await load(BOARD);
  }

  // Right to left: the columns run from the right, and so do their turns.
  {
    await load({ ...BOARD, direction: 'RL' });
    const b = await boxes();
    const done = b.get('done') as Rect;
    const todo = b.get('todo') as Rect;
    // Past the far side of Done, which is its left side.
    const to = await toScreen({ x: done.x + 10, y: done.y + 40 });
    await drag(await title('todo'), to, 10);
    await need(`${STORE()}.getState().doc.groups.at(-1).id === 'todo'`);
    await need(
      `${ED()}.getGeometry().groups.find(g => g.id === 'todo').x < ${done.x + 1}`
    );
    await settle();
    const now = await boxes();
    check(
      'right to left, a column dropped past the left of the last column goes last and is drawn leftmost',
      todo.x > done.x &&
        JSON.stringify(await columns()) ===
          JSON.stringify(['board', 'doing', 'done', 'todo']) &&
        (now.get('todo') as Rect).x < (now.get('done') as Rect).x,
      `${await columns()}`
    );
    await shot('stacks-9-right-to-left');
    await load(BOARD);
  }

  // A finger drags a card as a mouse does.
  {
    let touchId = 100;
    const touch = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
      const fingers: Finger[] = points.map((p, i) => ({
        x: p.x,
        y: p.y,
        id: touchId + i,
      }));
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    const from = await middle('t3');
    const b = await boxes();
    const t1 = b.get('t1') as Rect;
    const to = await toScreen({ x: t1.x + 40, y: t1.y + 4 });
    touchId += 2;
    await touch('start', [from]);
    for (let i = 1; i <= 12; i++) {
      await touch('move', [
        {
          x: from.x + ((to.x - from.x) * i) / 12,
          y: from.y + ((to.y - from.y) * i) / 12,
        },
      ]);
      await Bun.sleep(16);
    }
    await touch('end', []);
    await settle();
    await need(`${STORE()}.getState().doc.nodes[0].id === 't3'`);
    check(
      'a finger drags a card to the top of its column',
      JSON.stringify(await column('todo')) ===
        JSON.stringify(['t3', 't1', 't2']),
      `${await column('todo')}`
    );
    await undo();
  }

  // One drop on a board of 2,000 cards in 100 columns, timed from the
  // release to the picture drawn from the document. Reported, not held.
  {
    await load(bigBoard(100, 20));
    const b = await boxes();
    const into = b.get('c1-10') as Rect;
    const to = await toScreen({ x: into.x + 40, y: into.y + 4 });
    await drag(await middle('c0-3'), to, 10, { hold: true });
    await evaluate(`(() => {
      const ed = ${ED()};
      const t = window.__drop = { t0: 0, t1: 0 };
      window.addEventListener('pointerup', () => { t.t0 = performance.now(); }, { capture: true, once: true });
      const off = ed.subscribe(() => {
        const n = ed.getGeometry()?.nodes.find(x => x.id === 'c0-3');
        if (t.t0 && !t.t1 && n && n.x > ${into.x - 10}) { t.t1 = performance.now(); off(); }
      });
    })()`);
    await mouse('mouseReleased', to);
    await need('window.__drop.t1 > 0');
    const ms = await evaluate<number>('window.__drop.t1 - window.__drop.t0');
    console.log(
      `     one drop at 2,000 cards in 100 columns: ${ms.toFixed(1)} ms from release to the picture drawn (reported, not held)`
    );
    check(
      'a card dropped on a board of 2,000 cards lands in the other column',
      (await read()).nodes.find(n => n.id === 'c0-3')?.group === 'col1'
    );
    await load(BOARD);
  }

  check(
    'nothing was logged while dragging in a board of stacks',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
  );
}

/** Adding cards and columns to a board of stacks, and deleting a card. */
async function adding(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    state,
    geometry,
    toScreen,
    click,
    drag,
    key,
    check,
  } = page;
  console.log('\nadding to a board of stacks');
  const errorsBefore = errors.length;
  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const boxes = async (): Promise<Map<string, Rect>> => {
    const g = await geometry();
    return new Map<string, Rect>([
      ...g.nodes.map(n => [n.id, n] as const),
      ...g.groups.map(n => [n.id, n] as const),
    ]);
  };
  const column = async (id: string) =>
    (await read()).nodes.filter(n => n.group === id).map(n => n.id);
  const placed = async () =>
    (await read()).nodes
      .filter(
        n => n.group !== undefined && (n.x !== undefined || n.y !== undefined)
      )
      .map(n => n.id);
  const selected = async () => (await state()).selection[0] as string;
  const drawnAt = (id: string) =>
    need(
      `${ED()}.getStatus() === 'ok' && !!${ED()}.getGeometry()?.nodes.find(n => n.id === ${JSON.stringify(id)})`
    ).then(settle);
  const undo = async () => {
    const v = await evaluate<number>(`${STORE()}.getState().version`);
    await evaluate(`${STORE()}.undo()`);
    await need(`${STORE()}.getState().version !== ${v}`);
    await settle();
  };
  await evaluate(`${STORE()}.load(${JSON.stringify(BOARD)})`);
  await need(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${BOARD.nodes.length}`
  );
  await evaluate(`${ED()}.viewport.set({ x: 40, y: 40, zoom: 1 })`);
  await settle();
  const start = JSON.stringify(await read());

  // After the selected card, and at the end of the selected column.
  {
    const was = await boxes();
    await evaluate(`${STORE()}.select(['t1'])`);
    await evaluate(
      `${ED()}.place.add({ shape: 'rect', label: 'Added after' })`
    );
    const id = await selected();
    await drawnAt(id);
    const now = await boxes();
    check(
      'adding a node with a card selected puts it in that column right after the card, with no place',
      JSON.stringify(await column('todo')) ===
        JSON.stringify(['t1', id, 't2', 't3']) &&
        (await placed()).length === 0 &&
        (now.get(id) as Rect).y > (was.get('t1') as Rect).y &&
        (now.get('t2') as Rect).y > (was.get('t2') as Rect).y,
      `${await column('todo')}`
    );
    const fresh = (await read()).nodes.find(n => n.id === id);
    check(
      'and it is as wide as the card it follows, drawn so',
      fresh?.w === 240 && (now.get(id) as Rect).w === 240,
      JSON.stringify(fresh)
    );
    await shot('stacks-10-added-after-card');
    await evaluate(`${STORE()}.select(['doing'])`);
    await evaluate(`${ED()}.place.add({ shape: 'rect', label: 'Added last' })`);
    const last = await selected();
    await drawnAt(last);
    check(
      'and with a column selected, at the foot of that column',
      JSON.stringify(await column('doing')) ===
        JSON.stringify(['d1', 'd2', last]) && (await placed()).length === 0,
      `${await column('doing')}`
    );
    await undo();
    await undo();
    check('each add is one undo step', JSON.stringify(await read()) === start);
  }

  // Placed by a click, and typed with the text tool, at the gap clicked.
  {
    const b = await boxes();
    const d1 = b.get('d1') as Rect;
    const d2 = b.get('d2') as Rect;
    await evaluate(`${ED()}.place.arm({ shape: 'rect', label: 'Placed' })`);
    await click(await toScreen({ x: d1.x + 40, y: (d1.y + d1.h + d2.y) / 2 }));
    const id = await selected();
    await drawnAt(id);
    check(
      'a node placed by a click between two cards of a column takes that turn, with no place',
      JSON.stringify(await column('doing')) ===
        JSON.stringify(['d1', id, 'd2']) && (await placed()).length === 0,
      `${await column('doing')}`
    );
    await undo();
    const done = b.get('done') as Rect;
    const n3 = b.get('n3') as Rect;
    await evaluate(`${ED()}.setTool('text')`);
    await click(
      await toScreen({ x: n3.x + 40, y: (n3.y + n3.h + done.y + done.h) / 2 })
    );
    await need("!!document.querySelector('.drawsmith-text-field')");
    await browser.insertText('Typed in the column');
    await settle();
    await key('Enter', 'Enter', 13);
    await need(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Typed in the column')`
    );
    const typed = (await read()).nodes.find(
      n => n.label === 'Typed in the column'
    );
    await drawnAt(typed?.id as string);
    await need(
      `${ED()}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(typed?.id)}).y > ${n3.y + n3.h}`
    );
    check(
      'a click with the text tool at the foot of a column types a text element into it, with no place, seated under the last card',
      typed?.group === 'done' &&
        typed.x === undefined &&
        JSON.stringify(await column('done')) ===
          JSON.stringify(['n1', 'n2', 'n3', typed.id]),
      JSON.stringify(typed)
    );
    await shot('stacks-11-typed-in-column');
    await undo();
    check(
      'and one undo takes the text element and its words away',
      JSON.stringify(await read()) === start
    );
  }

  // A new column after the selected one, which takes a card.
  {
    const b = await boxes();
    await evaluate(`${STORE()}.select(['doing'])`);
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'frameSelection', args: {} })`
    );
    const id = await selected();
    await need(
      `${ED()}.getStatus() === 'ok' && !!${ED()}.getGeometry()?.groups.find(g => g.id === ${JSON.stringify(id)})`
    );
    await settle();
    const now = await boxes();
    const fresh = now.get(id) as Rect;
    const groups = ((await read()).groups ?? []).map(g => g.id);
    check(
      'Frame selection with a column selected adds an empty column after it, drawn between it and the next',
      JSON.stringify(groups) ===
        JSON.stringify(['board', 'todo', 'doing', id, 'done']) &&
        JSON.stringify((await read()).groups?.[3]?.layout) ===
          '{"name":"stack"}' &&
        fresh.x > (b.get('doing') as Rect).x &&
        (now.get('done') as Rect).x > fresh.x + fresh.w,
      `${groups} ${JSON.stringify(fresh)}`
    );
    check(
      'and the new column has an empty title and is as wide as the column beside it',
      (await read()).groups?.[3]?.label === '' &&
        fresh.w === (now.get('doing') as Rect).w,
      `${(await read()).groups?.[3]?.label} ${fresh.w}`
    );
    const t1 = b.get('t1') as Rect;
    await drag(
      await toScreen({ x: t1.x + t1.w / 2, y: t1.y + t1.h / 2 }),
      await toScreen({ x: fresh.x + fresh.w / 2, y: fresh.y + fresh.h / 2 }),
      10
    );
    await need(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 't1').group === ${JSON.stringify(id)}`
    );
    await settle();
    check(
      'and a card dropped on the empty column joins it',
      JSON.stringify(await column(id)) === JSON.stringify(['t1']) &&
        (await placed()).length === 0
    );
    await shot('stacks-12-new-column');
    await undo();
    await undo();
    check(
      'two undos take the card back and the column away',
      JSON.stringify(await read()) === start
    );
  }

  // Deleting a card closes its column up.
  {
    const b = await boxes();
    await evaluate(`${STORE()}.select(['t2'])`);
    await key('Delete', 'Delete', 46);
    await need(`!${STORE()}.getState().doc.nodes.some(n => n.id === 't2')`);
    await need(
      `${ED()}.getGeometry().nodes.find(n => n.id === 't3').y === ${(b.get('t2') as Rect).y}`
    );
    check(
      'deleting a card closes its column up and adds no line',
      (await read()).edges.length === 0 &&
        JSON.stringify(await column('todo')) === JSON.stringify(['t1', 't3'])
    );
    await undo();
    check('undo brings the card back', JSON.stringify(await read()) === start);
  }

  check(
    'nothing was logged while adding to a board of stacks',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
