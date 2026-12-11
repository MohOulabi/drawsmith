import type { DiagramNode, Id, KindUnit } from '@drawsmith/core';
import type {
  DeleteArgs,
  KindCommand,
  KindForm,
  Op,
  PasteArgs,
} from '@drawsmith/core/edit';
import { STATUSES, type Status, stageOf, stagesOf } from './roadmap-drawing';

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

// [!mark addStage:33]
/** Arguments of `addStage`. */
export interface AddStageArgs {
  /** The node the rail or a drop gives. Absent: a stage called New stage. */
  readonly node?: { readonly label?: string };
  /** Its turn among the stages, from 0. Absent: after the selected stage,
   *  else last. */
  readonly index?: number;
}

/** Adds a planned stage of two weeks and selects it. */
const addStage: KindCommand<AddStageArgs> = {
  run(ctx, args) {
    const { unit } = ctx;
    const stages = stagesOf(unit.nodes).map(n => n.id);
    const after = selectedStage(unit);
    const index =
      args?.index ??
      (after !== undefined ? stages.indexOf(after) + 1 : stages.length);
    const next = stages[index];
    const id = unit.newId('node');
    const node: DiagramNode = {
      id,
      label: args?.node?.label ?? 'New stage',
      meta: { weeks: 2, status: 'planned' },
      // [!note In a region of a canvas, the new stage joins that region.]
      ...(unit.region !== null ? { group: unit.region } : {}),
    };
    const at =
      next !== undefined
        ? ctx.doc.nodes.findIndex(n => n.id === next)
        : ctx.doc.nodes.length;
    return { ops: [{ op: 'add', node, at }], select: [id] };
  },
};

// [!mark addMilestone:16]
/** Adds a milestone at the end of a stage and selects it. */
const addMilestone: KindCommand<MilestoneArgs> = {
  run(ctx, args) {
    const { unit } = ctx;
    const stage = args?.stage ?? selectedStage(unit);
    if (stage === undefined || !unit.node(stage)) return { ops: [] };
    const id = unit.newId('node');
    const node: DiagramNode = {
      id,
      label: args?.node?.label ?? 'Milestone',
      meta: { stage },
      ...(unit.region !== null ? { group: unit.region } : {}),
    };
    return { ops: [{ op: 'add', node }], select: [id] };
  },
};

// [!mark link:24]
/** Arguments of `link`. */
export interface LinkArgs {
  /** The stage that must come first. */
  readonly from: Id;
  /** The stage that waits for it. */
  readonly to: Id;
}

/** Draws a line from one stage to a later stage that waits for it. */
const link: KindCommand<LinkArgs> = {
  needs: ['connect'],
  run(ctx, args) {
    const { unit } = ctx;
    const known = unit.edges.some(
      e => e.from === args.from && e.to === args.to
    );
    if (known || args.from === args.to) return { ops: [] };
    const id = unit.newId('edge');
    return {
      ops: [{ op: 'add', edge: { id, from: args.from, to: args.to } }],
      select: [id],
    };
  },
};

// [!mark deleteElements:21]
/** The roadmap's own delete: before a stage goes, its milestones move to
 *  the stage before it, or after it when it was the first. Only with no
 *  stage left do they go with it. */
const deleteStages: KindForm<DeleteArgs> = {
  run(ctx, args) {
    const going = new Set(args.ids ?? ctx.selection);
    const stages = stagesOf(ctx.unit.nodes);
    const staying = stages.filter(s => !going.has(s.id));
    const moved: Op[] = [];
    for (const node of ctx.unit.nodes) {
      const stage = stageOf(node);
      if (stage === undefined || !going.has(stage) || going.has(node.id))
        continue;
      const at = stages.findIndex(s => s.id === stage);
      const home = staying.findLast(s => stages.indexOf(s) < at) ?? staying[0];
      if (home) moved.push(withMeta(node, { stage: home.id }));
    }
    // [!note The editor's own delete, run after the milestones move. None of them lacks its stage then, so it takes none of them.]
    return ctx.builtin(args, { before: moved });
  },
};

// [!mark paste:16]
/** Paste: a milestone pasted without its stage lands under the selected
 *  stage. Copies of a stage and its milestones keep together on their
 *  own, since the kind says `meta.stage` holds an id. */
const pasteUnder: KindForm<PasteArgs> = {
  run(ctx, args) {
    const stage = selectedStage(ctx.unit);
    const copied = new Set(args.elements.nodes.map(n => n.id));
    const nodes = args.elements.nodes.map(node => {
      const from = stageOf(node);
      return stage === undefined || from === undefined || copied.has(from)
        ? node
        : { ...node, meta: { ...node.meta, stage } };
    });
    return ctx.builtin({ ...args, elements: { ...args.elements, nodes } });
  },
};

// [!mark setStatus:14]
/** Sets where the selected stages are in their work. */
const setStatus: KindCommand<{ readonly value: Status }> = {
  run(ctx, args) {
    if (!STATUSES.includes(args.value)) return { ops: [] };
    const ops: Op[] = [];
    for (const id of ctx.unit.selection) {
      const node = ctx.unit.node(id);
      if (!node || stageOf(node) !== undefined) continue;
      if (node.meta?.status !== args.value)
        ops.push(withMeta(node, { status: args.value }));
    }
    return { ops };
  },
};

/** The roadmap's commands, by their short names. */
export const roadmapCommands = {
  moveStage,
  setWeeks,
  addStage,
  addMilestone,
  pinMilestone,
  link,
  setStatus,
  // [!note These two names are the editor's own commands. Given here, they run in their place inside a roadmap.]
  deleteElements: deleteStages,
  paste: pasteUnder,
};
