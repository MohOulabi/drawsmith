// The five kinds of step, as data: each is a host shape with named ports,
// a size, and the settings it keeps in its node's `meta`. Nothing here
// knows React or the page; the cards, the rail and the inspector read it.

import {
  DEFAULT_CORNERS,
  type DiagramNode,
  type ShapeDefinition,
} from '@drawsmith/core';

export const KINDS = ['trigger', 'action', 'condition', 'wait', 'end'] as const;
export type Kind = (typeof KINDS)[number];

/** Every step is drawn this size, in canvas units. */
export const STEP_SIZE = { w: 216, h: 92 } as const;

/** A setting's field: its key, what it takes, and its first value. */
export type Field =
  | { key: string; type: 'text'; first: string }
  | { key: string; type: 'number'; first: number; min: number; max: number }
  | { key: string; type: 'choice'; first: string; choices: readonly string[] };

interface KindInfo {
  /** The port a line arrives at, if any. */
  input: boolean;
  /** The ports lines leave from, in order. */
  outputs: readonly string[];
  fields: readonly Field[];
}

export const KIND_INFO: Record<Kind, KindInfo> = {
  trigger: {
    input: false,
    outputs: ['next'],
    fields: [
      {
        key: 'event',
        type: 'choice',
        first: 'order',
        choices: ['order', 'schedule', 'webhook'],
      },
      { key: 'source', type: 'text', first: 'Shop' },
    ],
  },
  action: {
    input: true,
    outputs: ['done', 'failed'],
    fields: [
      { key: 'service', type: 'text', first: 'Payments' },
      { key: 'task', type: 'text', first: 'Charge the card' },
      {
        key: 'fails',
        type: 'choice',
        first: 'never',
        choices: ['never', 'sometimes', 'always'],
      },
    ],
  },
  condition: {
    input: true,
    outputs: ['yes', 'no'],
    fields: [
      { key: 'question', type: 'text', first: 'Is it in stock?' },
      { key: 'chance', type: 'number', first: 70, min: 0, max: 100 },
    ],
  },
  wait: {
    input: true,
    outputs: ['next'],
    fields: [
      { key: 'seconds', type: 'number', first: 2, min: 1, max: 60 },
      { key: 'reason', type: 'text', first: 'for the stock to arrive' },
    ],
  },
  end: {
    input: true,
    outputs: [],
    fields: [
      {
        key: 'outcome',
        type: 'choice',
        first: 'success',
        choices: ['success', 'cancelled'],
      },
    ],
  },
};

/** The input port's name. */
export const INPUT = 'in';

export type Settings = Record<string, string | number>;

/** What a step keeps in its node's `meta`. */
export interface StepMeta {
  settings?: Settings;
  /** Turned off: a run passes over it. */
  off?: boolean;
}

/** The kind of a node, from its shape `custom:<kind>`, or undefined for
 *  anything else. */
export function kindOf(node: DiagramNode | undefined): Kind | undefined {
  const name = node?.shape?.replace(/^custom:/, '');
  return (KINDS as readonly string[]).includes(name ?? '')
    ? (name as Kind)
    : undefined;
}

export function metaOf(node: DiagramNode): StepMeta {
  return (node.meta ?? {}) as StepMeta;
}

/** A step's settings, with each one it has not set at its first value. */
export function settingsOf(node: DiagramNode): Settings {
  const kind = kindOf(node);
  const out: Settings = {};
  for (const f of kind ? KIND_INFO[kind].fields : []) out[f.key] = f.first;
  return { ...out, ...metaOf(node).settings };
}

/** A new step's node, as the rail places it. */
export function newStep(kind: Kind, label: string): Omit<DiagramNode, 'id'> {
  return {
    shape: `custom:${kind}`,
    label,
    ...STEP_SIZE,
    meta: { settings: settingsOf({ id: '', shape: `custom:${kind}` }) },
  };
}

/** A rectangle with the theme's soft corners, as path data. */
function box(w: number, h: number, r: number): string {
  return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
}

/** Where output `i` of `count` sits down the card's side, from 0 to 1. */
export function outputAt(i: number, count: number): number {
  return count === 1 ? 0.5 : 0.42 + (0.3 * i) / (count - 1);
}

/**
 * The shapes of the five kinds. Lines arrive on one side and leave from
 * the other: the left and the right, or mirrored for a page that reads
 * from the right, so a workflow flows the way its words do.
 */
export function stepShapes(rtl: boolean): ShapeDefinition[] {
  const [inX, outX] = rtl ? [1, 0] : [0, 1];
  const [inDir, outDir] = rtl
    ? (['right', 'left'] as const)
    : (['left', 'right'] as const);
  return KINDS.map(kind => {
    const { input, outputs } = KIND_INFO[kind];
    return {
      name: `custom:${kind}`,
      size: STEP_SIZE,
      outline: (w, h, _node, c = DEFAULT_CORNERS) => box(w, h, c.rect),
      ports: [
        ...(input ? [{ name: INPUT, x: inX, y: 0.5, dir: inDir }] : []),
        ...outputs.map((name, i) => ({
          name,
          x: outX,
          y: outputAt(i, outputs.length),
          dir: outDir,
        })),
      ],
    };
  });
}
