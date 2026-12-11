import { defineKind, type KindHandle } from '@drawsmith/core';
import type { KindTypes } from '@drawsmith/core/edit';
import { fillWord } from '@drawsmith/core/kind-kit';
import { roadmapCommands } from './roadmap-commands';
import {
  layOut,
  roadmapLook,
  STATUSES,
  stageOf,
  stageShape,
  stagesOf,
  statusOf,
  WEEK,
  weeksOf,
} from './roadmap-drawing';
import { lengthMove, milestoneMove, stageMove } from './roadmap-moves';
import { readRoadmap, writeRoadmap } from './roadmap-text';

/** A roadmap: stages in a row, each as long as its weeks, milestones at
 *  the end of their stage, and lines from a stage to one that waits for
 *  it. */
export const roadmap = defineKind<KindTypes>({
  name: 'custom:roadmap',
  label: 'Roadmap',
  // [!mark words:27]
  words: {
    stage: 'Stage',
    milestone: 'Milestone',
    moveStage: 'Move stage',
    setWeeks: 'Change length',
    addStage: 'Add stage after',
    addMilestone: 'Add milestone',
    pinMilestone: 'Move milestone',
    link: 'Add waiting line',
    setStatus: 'Set status',
    markDone: 'Mark done',
    status: 'Status',
    planned: 'Planned',
    doing: 'Doing',
    done: 'Done',
    weeks: '{weeks} weeks',
    length: 'Length',
    plus: 'Add a stage at the end',
    before: 'Before {name}',
    after: 'After {name}',
    dueAt: 'Due at the end of {name}',
    later: 'A stage can only wait for one before it.',
    onlyStages: 'Lines join stages, not milestones.',
    runs: 'It runs {weeks} weeks, from {first} to {last}.',
    keysHelp:
      'Roadmap. Enter adds a stage after the selected one, Shift and Enter a milestone, and the arrow keys move a stage.',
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
  // [!mark keys:4]
  keys: {
    Enter: 'addStage',
    'Shift+Enter': 'addMilestone',
  },
  // [!mark menu:5]
  menu: [
    { command: 'addStage' },
    { command: 'addMilestone' },
    { command: 'setStatus', args: { value: 'done' }, label: 'markDone' },
  ],
  // [!mark panel:23]
  panel: [
    {
      field: 'status',
      type: 'choice',
      choices: STATUSES,
      read: (element, unit) => {
        const node = unit.node(element.id);
        return node && stageOf(node) === undefined ? statusOf(node) : undefined;
      },
      command: 'setStatus',
    },
    {
      field: 'length',
      type: 'number',
      min: 1,
      read: (element, unit) => {
        const node = unit.node(element.id);
        return node && stageOf(node) === undefined ? weeksOf(node) : undefined;
      },
      command: 'setWeeks',
      // [!note Run once for each selected stage, all as one undo step.]
      args: (value, element) => ({ id: element.id, weeks: Number(value) }),
    },
  ],
  // [!mark handles:24]
  handles(ctx, thing) {
    const node = ctx.node(thing.id);
    if (!node || stageOf(node) !== undefined) return [];
    const { box } = thing;
    const end = box.x + weeksOf(node) * WEEK;
    const out: KindHandle[] = [];
    // The square at the end of a selected stage's weeks starts the length move.
    if (thing.selected)
      out.push({
        name: 'length',
        at: { x: end, y: box.y + box.h },
        glyph: 'square',
        grip: 'length',
      });
    // A plus after the last stage adds the next one.
    if (stagesOf(ctx.nodes).at(-1)?.id === thing.id)
      out.push({
        name: 'plus',
        at: { x: box.x + box.w, y: box.y + box.h / 2 },
        offset: { x: 22, y: 0 },
        run: { command: 'addStage' },
      });
    return out;
  },
  // [!mark describe:8]
  describe(doc, words) {
    const stages = stagesOf(doc.nodes);
    const first = stages[0]?.label;
    const last = stages.at(-1)?.label;
    if (!first || !last) return [];
    const weeks = stages.reduce((sum, s) => sum + weeksOf(s), 0);
    return [fillWord(words, 'runs', { weeks, first, last })];
  },
  // [!mark rules:16]
  rules: {
    named: {
      check: doc =>
        doc.nodes.flatMap((n, i) =>
          n.label?.trim()
            ? []
            : [
                {
                  path: `nodes[${i}].label`,
                  code: 'custom:unnamed',
                  message: 'Every stage and milestone needs a name.',
                },
              ]
        ),
    },
  },
  // [!mark text:2]
  read: readRoadmap,
  write: writeRoadmap,
});
