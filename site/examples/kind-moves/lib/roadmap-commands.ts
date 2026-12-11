import type { DiagramNode, Id, KindUnit } from '@drawsmith/core';
import type { KindCommand, Op } from '@drawsmith/core/edit';
import { stageOf, stagesOf } from './roadmap-drawing';

/** The stage the selection is about: a selected stage, else the stage of
 *  a selected milestone. */
export function selectedStage(unit: KindUnit): Id | undefined {
  for (const id of unit.selection) {
    const node = unit.node(id);
    if (!node) continue;
    return stageOf(node) ?? node.id;
  }
  return undefined;
}

/** `node` with `meta` laid over its own. */
function withMeta(node: DiagramNode, meta: Record<string, unknown>): Op {
  return {
    op: 'update',
    id: node.id,
    set: { meta: { ...node.meta, ...meta } },
  };
}

// [!mark moveStage:29]
/** Arguments of `moveStage`. */
export interface MoveStageArgs {
  /** The stage. Absent: the selected one. */
  readonly id?: Id;
  /** Its new turn among the other stages, from 0. */
  readonly index: number;
}

/** Moves a stage to another turn in the row. */
const moveStage: KindCommand<MoveStageArgs> = {
  needs: ['move'], // [!note The editor's move switch turns it off, as it turns off dragging.]
  run(ctx, args) {
    const stages = stagesOf(ctx.unit.nodes).map(n => n.id);
    const id = args.id ?? selectedStage(ctx.unit);
    if (id === undefined || !stages.includes(id)) return { ops: [] };
    const others = stages.filter(s => s !== id);
    const index = Math.max(0, Math.min(others.length, args.index));
    if (stages.indexOf(id) === index) return { ops: [] };
    // The stages run in document order, so the stage goes before the one
    // that will follow it, or after the one before it.
    const rest = ctx.doc.nodes.filter(n => n.id !== id);
    const next = others[index];
    const to =
      next !== undefined
        ? rest.findIndex(n => n.id === next)
        : rest.findIndex(n => n.id === others[index - 1]) + 1;
    return { ops: [{ op: 'reorder', id, to }], select: [id] };
  },
};

// [!mark setWeeks:19]
/** Arguments of `setWeeks`. */
export interface SetWeeksArgs {
  /** The stage. Absent: the selected one. */
  readonly id?: Id;
  /** How many weeks it takes. */
  readonly weeks: number;
}

/** Sets how long a stage takes. */
const setWeeks: KindCommand<SetWeeksArgs> = {
  needs: ['resize'],
  run(ctx, args) {
    const node = ctx.unit.node(args.id ?? selectedStage(ctx.unit) ?? '');
    const weeks = Math.max(1, Math.round(args.weeks));
    if (!node || stageOf(node) !== undefined || node.meta?.weeks === weeks)
      return { ops: [] };
    return { ops: [withMeta(node, { weeks })] };
  },
};

// [!mark pinMilestone:22]
/** Arguments of `addMilestone` and `pinMilestone`. */
export interface MilestoneArgs {
  /** The node the rail or a drop gives, for `addMilestone`. */
  readonly node?: { readonly label?: string };
  /** The milestone, for `pinMilestone`. Absent: the selected one. */
  readonly id?: Id;
  /** The stage it is due at the end of. Absent: the selected stage. */
  readonly stage?: Id;
}

/** Moves a milestone to the end of another stage. */
const pinMilestone: KindCommand<MilestoneArgs> = {
  needs: ['move'],
  run(ctx, args) {
    const { unit } = ctx;
    const node = unit.node(args?.id ?? unit.selection[0] ?? '');
    const stage = args?.stage;
    if (!node || stage === undefined || stageOf(node) === stage)
      return { ops: [] };
    return { ops: [withMeta(node, { stage })], select: [node.id] };
  },
};

/** The roadmap's commands, by their short names. */
export const roadmapCommands = {
  moveStage,
  setWeeks,
  pinMilestone,
};
