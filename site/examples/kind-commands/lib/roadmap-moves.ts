import type { Id, KindContext, Landing, Move } from '@drawsmith/core';
import { between, fillWord, type Gap, slide } from '@drawsmith/core/kind-kit';
import { stageOf, stagesOf, WEEK, weeksOf } from './roadmap-drawing';

// [!mark gaps:32]
/** A gap a stage dragged there lands in: its turn among the others. */
interface Turn extends Gap {
  readonly index: number;
}

/** The gaps round the other stages, as drawn when the drag began:
 *  before the first, between each two, and after the last. */
function turns(ctx: KindContext, moving: Id | undefined): Turn[] {
  const stages = stagesOf(ctx.start.doc.nodes);
  const others = stages.filter(s => s.id !== moving);
  const boxes = others.map(s => ctx.start.boxes.get(s.id));
  if (others.length === 0 || boxes.some(b => !b)) return [];
  const drawn = boxes as NonNullable<(typeof boxes)[number]>[];
  const here = stages.findIndex(s => s.id === moving);
  const tall = drawn[0]?.h ?? 0;
  const out: Turn[] = [];
  for (let i = 0; i <= others.length; i++) {
    const before = drawn[i - 1];
    const after = drawn[i];
    const x = before ? before.x + before.w + 2 : (after?.x ?? 0) - 2;
    const beside = others[i - 1] ?? others[i];
    out.push({
      index: i,
      // [!note The line drawn in the gap while the pointer is held there.]
      line: { from: { x, y: -12 }, to: { x, y: tall + 12 } },
      // [!note The gap the stage stands in already: dropped there, nothing changes.]
      here: i === here,
      word: fillWord(ctx.words, others[i - 1] ? 'after' : 'before', {
        name: beside?.label ?? '',
      }),
    });
  }
  return out;
}

// [!mark stage:12]
/** A stage dragged to another turn, or moved there by the arrow keys. */
export const stageMove: Move = between<Turn>({
  // [!note Which things this move is for: the stages, and not a locked one.]
  of: (element, ctx) => {
    const node = ctx.node(element.id);
    return !!node && stageOf(node) === undefined && !ctx.locked(element.id);
  },
  gaps: (ctx, ids) => turns(ctx, ids[0]),
  apply: (turn, _ctx, ids) => ({
    command: 'moveStage',
    args: { id: ids[0], index: turn.index },
  }),
});

// [!mark length:35]
/** A stage's end dragged along the row to make it longer or shorter, a
 *  week at a time. It starts from the handle named `length`. */
export const lengthMove: Move = slide({
  axis: 'x',
  grip: 'length',
  of: (element, ctx) => {
    const node = ctx.node(element.id);
    return !!node && stageOf(node) === undefined;
  },
  // [!note Where the stage's weeks end, which a stage wider than its weeks for its name does not show.]
  value: (ctx, ids) => {
    const box = ctx.start.boxes.get(ids[0] as Id);
    const node = ctx.start.doc.nodes.find(n => n.id === ids[0]);
    return box && node ? box.x + weeksOf(node) * WEEK : 0;
  },
  range: (ctx, ids) => ({ from: startOf(ctx, ids) + WEEK }),
  snaps: (ctx, ids) =>
    Array.from({ length: 26 }, (_, i) => startOf(ctx, ids) + (i + 1) * WEEK),
  step: WEEK,
  word: (value, ctx, ids) =>
    fillWord(ctx.words, 'weeks', {
      weeks: weeksAt(value, ctx, ids),
    }),
  apply: (value, ctx, ids) => ({
    command: 'setWeeks',
    args: { id: ids[0], weeks: weeksAt(value, ctx, ids) },
  }),
});

function startOf(ctx: KindContext, ids: readonly Id[]): number {
  return ctx.start.boxes.get(ids[0] as Id)?.x ?? 0;
}

function weeksAt(value: number, ctx: KindContext, ids: readonly Id[]) {
  return Math.max(1, Math.round((value - startOf(ctx, ids)) / WEEK));
}

// [!mark milestone:50]
/** A milestone dragged onto another stage, or moved to the stage before
 *  or after by the arrow keys. Written by hand: `land` says what a drop
 *  where the pointer is would do. */
export const milestoneMove: Move = {
  of: (element, ctx) => {
    const node = ctx.node(element.id);
    return !!node && stageOf(node) !== undefined && !ctx.locked(element.id);
  },
  land(ctx, ids, pointer) {
    // The stage under the pointer, else the one nearest along the row.
    const stages = stagesOf(ctx.start.doc.nodes);
    let best: { id: Id; far: number } | undefined;
    for (const stage of stages) {
      const box = ctx.start.boxes.get(stage.id);
      if (!box) continue;
      const far = Math.abs(box.x + box.w / 2 - pointer.at.x);
      if (!best || far < best.far) best = { id: stage.id, far };
    }
    return best ? onto(ctx, ids, best.id) : null;
  },
  step(ctx, ids, way) {
    const node = ctx.node(ids[0] as Id);
    const stages = stagesOf(ctx.nodes);
    const at = stages.findIndex(s => s.id === (node && stageOf(node)));
    const by = way === 'left' ? -1 : way === 'right' ? 1 : 0;
    const next = stages[at + by];
    // [!note Null leaves the key to the editor, which does nothing with Up and Down here.]
    return by !== 0 && next ? onto(ctx, ids, next.id) : null;
  },
};

/** The landing of milestones `ids` at the end of `stage`. */
function onto(ctx: KindContext, ids: readonly Id[], stage: Id): Landing {
  const name = ctx.node(stage)?.label ?? '';
  const moving = ids.filter(id => {
    const node = ctx.node(id);
    return node && stageOf(node) !== stage;
  });
  return {
    // [!note With no run, a drop on the stage it is already at changes nothing.]
    ...(moving.length > 0
      ? {
          run: moving.map(id => ({
            command: 'pinMilestone',
            args: { id, stage },
          })),
        }
      : {}),
    into: stage, // [!note The stage it would land on is outlined.]
    word: fillWord(ctx.words, 'dueAt', { name }),
  };
}
