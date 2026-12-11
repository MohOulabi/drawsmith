import { defineKind } from '@drawsmith/core';
import type { KindTypes } from '@drawsmith/core/edit';
import { roadmapCommands } from './roadmap-commands';
import {
  layOut,
  roadmapLook,
  stageOf,
  stageShape,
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
  // [!mark words:12]
  words: {
    stage: 'Stage',
    milestone: 'Milestone',
    moveStage: 'Move stage',
    setWeeks: 'Change length',
    pinMilestone: 'Move milestone',
    weeks: '{weeks} weeks',
    length: 'Length',
    before: 'Before {name}',
    after: 'After {name}',
    dueAt: 'Due at the end of {name}',
  },
  shapes: [stageShape],
  layout: {
    run: async (doc, { sizes }) => layOut(doc, sizes),
    runNow: (doc, { sizes }) => layOut(doc, sizes),
  },
  look: roadmapLook,
  editing: {
    byPosition: false,
    bends: false,
    ends: false,
    // [!mark moves:1]
    moves: { stage: stageMove, length: lengthMove, milestone: milestoneMove },
  },
  // [!mark commands:1]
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
