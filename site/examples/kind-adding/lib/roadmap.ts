import { defineKind } from '@drawsmith/core';
import type { KindTypes } from '@drawsmith/core/edit';
import { fillWord } from '@drawsmith/core/kind-kit';
import { roadmapCommands } from './roadmap-commands';
import {
  layOut,
  roadmapLook,
  stageOf,
  stageShape,
  stagesOf,
  WEEK,
  weeksOf,
} from './roadmap-drawing';
import { lengthMove, milestoneMove, stageMove } from './roadmap-moves';

/** A roadmap: stages in a row, each as long as its weeks, milestones at
 *  the end of their stage, and lines from a stage to one that waits for
 *  it. */
export const roadmap = defineKind<KindTypes>({
  name: 'custom:roadmap',
  label: 'Roadmap',
  // [!mark words:17]
  words: {
    stage: 'Stage',
    milestone: 'Milestone',
    moveStage: 'Move stage',
    setWeeks: 'Change length',
    addStage: 'Add stage after',
    addMilestone: 'Add milestone',
    pinMilestone: 'Move milestone',
    link: 'Add waiting line',
    weeks: '{weeks} weeks',
    length: 'Length',
    before: 'Before {name}',
    after: 'After {name}',
    dueAt: 'Due at the end of {name}',
    later: 'A stage can only wait for one before it.',
    onlyStages: 'Lines join stages, not milestones.',
  },
  shapes: [stageShape],
  // [!mark nodes:4] [!note The rail of the ready-made editor offers these while a roadmap is open.]
  nodes: {
    stage: { shape: 'custom:stage', label: 'New stage' },
    milestone: { shape: 'stadium', label: 'Milestone' },
  },
  layout: {
    run: async (doc, { sizes }) => layOut(doc, sizes),
    runNow: (doc, { sizes }) => layOut(doc, sizes),
  },
  look: roadmapLook,
  editing: {
    byPosition: false,
    bends: false,
    ends: false,
    moves: { stage: stageMove, length: lengthMove, milestone: milestoneMove },
    // [!mark needs:5]
    idFields: ['meta.stage'], // [!note So a copy of a stage takes its milestones along, and they name the copy.]
    needs: (_unit, element) => {
      const stage = element.meta?.stage;
      return typeof stage === 'string' ? [stage] : [];
    },
    // [!mark add:26]
    add(ctx, node, pointer) {
      // The stage under the pointer, else the last one.
      const stages = stagesOf(ctx.nodes);
      const under = ctx.hit(pointer.at);
      const stage =
        stages.find(s => s.id === under) ??
        stages.find(s => {
          const box = ctx.boxes.get(s.id);
          return box && pointer.at.x >= box.x && pointer.at.x <= box.x + box.w;
        }) ??
        stages.at(-1);
      if (node.shape === 'stadium') {
        if (!stage) return { word: ctx.words.onlyStages ?? '' };
        return {
          run: { command: 'addMilestone', args: { node, stage: stage.id } },
          into: stage.id,
          word: fillWord(ctx.words, 'dueAt', { name: stage.label ?? '' }),
        };
      }
      const index = stage ? stages.indexOf(stage) + 1 : stages.length;
      return {
        run: { command: 'addStage', args: { node, index } },
        ...(stage ? { into: stage.id } : {}),
        word: fillWord(ctx.words, 'after', { name: stage?.label ?? '' }),
      };
    },
    // [!mark connect:24]
    connectsFrom: (ctx, id) => {
      const node = ctx.node(id);
      return !!node && stageOf(node) === undefined;
    },
    connect(ctx, from, pointer) {
      const to = ctx.hit(pointer.at);
      const target = to === undefined ? undefined : ctx.node(to);
      const start = ctx.boxes.get(from);
      const end = to === undefined ? undefined : ctx.boxes.get(to);
      if (!target || !start || !end || to === from) return null;
      if (stageOf(target) !== undefined)
        return { word: ctx.words.onlyStages ?? '' };
      const stages = stagesOf(ctx.nodes).map(s => s.id);
      if (stages.indexOf(to as string) < stages.indexOf(from))
        return { word: ctx.words.later ?? '' };
      return {
        run: { command: 'link', args: { from, to } },
        into: to,
        preview: [
          { x: start.x + start.w / 2, y: start.y },
          { x: end.x + end.w / 2, y: end.y },
        ],
      };
    },
  },
  commands: roadmapCommands,
  // [!mark handles:13]
  handles(ctx, thing) {
    const node = ctx.node(thing.id);
    if (!node || stageOf(node) !== undefined || !thing.selected) return [];
    const { box } = thing;
    // [!note A square at the end of the stage's weeks. Its grip names the move a drag from it starts.]
    return [
      {
        name: 'length',
        at: { x: box.x + weeksOf(node) * WEEK, y: box.y + box.h },
        glyph: 'square',
        grip: 'length',
      },
    ];
  },
});
