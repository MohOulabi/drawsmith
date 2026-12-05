// The five step types, as data for `defineSteps`: their ports, the
// settings they start with, the fields the inspector offers, and how each
// is drawn. Nothing here knows React or the page; the cards, the rail and
// the inspector read it through the types it makes.

import {
  type BuiltinShape,
  DEFAULT_CORNERS,
  type ShapePart,
} from '@drawsmith/core';
import {
  defineSteps,
  type StepType,
  type StepTypes,
  type WorkflowLabels,
} from '@drawsmith/workflow';
import { glyphParts } from './glyphs';

export const STEP_TYPES = [
  'trigger',
  'action',
  'condition',
  'wait',
  'end',
] as const;
export type StepTypeName = (typeof STEP_TYPES)[number];

/** Every step is drawn this size, in canvas units. */
export const STEP_SIZE = { w: 216, h: 92 } as const;

/** A setting's field as the inspector shows it: its key, and what it
 *  takes. The value it starts at is the type's own setting. */
export type Field =
  | { key: string; type: 'text' }
  | { key: string; type: 'number'; min: number; max: number }
  | { key: string; type: 'choice'; choices: readonly string[] };

/** What the page keeps about each type: the fields its inspector shows. */
export interface StepTypeData {
  fields: readonly Field[];
}

/** Where a card's second and third rows are, from 0 to 1 down its side:
 *  a step with two outs has them there, beside their names. */
const TWO_OUTS = [0.42, 0.72] as const;

/** The types as data, with no drawing yet. */
const STEP_TYPE_DEFS = {
  trigger: {
    outs: [{ name: 'next', maxEdges: 1 }],
    settings: { event: 'order', source: 'Shop' },
    data: {
      fields: [
        {
          key: 'event',
          type: 'choice',
          choices: ['order', 'schedule', 'webhook'],
        },
        { key: 'source', type: 'text' },
      ],
    },
  },
  action: {
    ins: [{ name: 'in' }],
    outs: [
      { name: 'done', maxEdges: 1, at: TWO_OUTS[0] },
      { name: 'failed', maxEdges: 1, at: TWO_OUTS[1] },
    ],
    settings: { service: 'Payments', task: 'Charge the card', fails: 'never' },
    data: {
      fields: [
        { key: 'service', type: 'text' },
        { key: 'task', type: 'text' },
        {
          key: 'fails',
          type: 'choice',
          choices: ['never', 'sometimes', 'always'],
        },
      ],
    },
  },
  condition: {
    ins: [{ name: 'in' }],
    outs: [
      { name: 'yes', maxEdges: 1, required: true, at: TWO_OUTS[0] },
      { name: 'no', maxEdges: 1, required: true, at: TWO_OUTS[1] },
    ],
    settings: { question: 'Is it in stock?', chance: 70 },
    data: {
      fields: [
        { key: 'question', type: 'text' },
        { key: 'chance', type: 'number', min: 0, max: 100 },
      ],
    },
  },
  wait: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'next', maxEdges: 1 }],
    settings: { seconds: 2, reason: 'for the stock to arrive' },
    data: {
      fields: [
        { key: 'seconds', type: 'number', min: 1, max: 60 },
        { key: 'reason', type: 'text' },
      ],
    },
  },
  end: {
    ins: [{ name: 'in' }],
    settings: { outcome: 'success' },
    data: {
      fields: [
        { key: 'outcome', type: 'choice', choices: ['success', 'cancelled'] },
      ],
    },
  },
} as const satisfies Record<StepTypeName, StepType & { data: StepTypeData }>;

/** The types as the page and its script use them. */
export type OrderStepTypes = StepTypes<typeof STEP_TYPE_DEFS>;

/** A rectangle with the theme's soft corners, as path data. */
function box(w: number, h: number, r: number): string {
  return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
}

/** Where a card draws its first row, in canvas units, as its own layout
 *  (the registry's `step-card`) puts it: inside a 12-unit side padding and a
 *  10-unit top one, a row as tall as a line of the card's name, with the
 *  type's 16-unit icon at its start, the name after an 8-unit gap, and
 *  the on switch (28 wide, after its own gap) at its end. */
export const CARD_ROW = {
  side: 12,
  top: 10,
  height: 19.6,
  icon: 16,
  gap: 8,
  end: 36,
} as const;

/** Where a card writes its type, in canvas units: at the start of its
 *  last row, above an 8-unit bottom padding, 11 units high, in capitals
 *  as the card writes it; `baseline` is how far above the bottom edge the
 *  words stand. */
export const CARD_STEP_TYPE = { size: 11, baseline: 12 } as const;

/** The built-in each type is written as where a format cannot draw a
 *  step, as Mermaid cannot: a decision as a diamond, the ends of a
 *  workflow as stadiums, the rest as rectangles. */
const STAND_INS: Partial<Record<StepTypeName, BuiltinShape>> = {
  trigger: 'stadium',
  condition: 'diamond',
  end: 'stadium',
};

/**
 * The five types for a page in one language. Lines arrive on one side and
 * leave from the other: the left and the right, or mirrored for a page
 * that reads from the right, so a workflow flows the way its words do.
 * Each shape draws what its card shows where the card shows it: the type's
 * icon and, through the label box, the step's name on the first row, and
 * the type's name (in `labels.stepTypes`) on the last, so a picture of a
 * workflow looks like the workflow though the cards are HTML. On screen
 * the cards cover the shapes. `padding` is the node's padding round its
 * label in the theme the page draws with (`node.padding`), which the label
 * box allows for so the name sits on the row.
 */
export function orderStepTypes(
  rtl: boolean,
  labels: Partial<WorkflowLabels>,
  padding: number
): OrderStepTypes {
  const words = labels.stepTypes ?? {};
  const shaped = Object.fromEntries(
    STEP_TYPES.map(stepType => {
      const { side, top, height, icon, gap, end } = CARD_ROW;
      const stand = STAND_INS[stepType];
      const parts = (
        w: number,
        h: number,
        node: { id: string }
      ): ShapePart[] =>
        // A palette's picture of the shape is drawn for a node with no id
        // (`shapePreview`), which has no card: it keeps its plain outline.
        node.id === ''
          ? []
          : [
              ...glyphParts(
                stepType,
                rtl ? w - side - icon : side,
                top + (height - icon) / 2,
                icon,
                rtl
              ),
              {
                type: 'text',
                x: rtl ? w - side : side,
                y: h - CARD_STEP_TYPE.baseline,
                text: (words[stepType] ?? stepType).toLocaleUpperCase(),
                size: CARD_STEP_TYPE.size,
                anchor: rtl ? 'end' : 'start',
              },
            ];
      return [
        stepType,
        {
          ...STEP_TYPE_DEFS[stepType],
          shape: {
            size: STEP_SIZE,
            ...(stand ? { standIn: stand } : {}),
            outline: (w: number, h: number, _n: unknown, c = DEFAULT_CORNERS) =>
              box(w, h, c.rect),
            parts,
            // The name's room between the icon and the switch, centred on
            // the row once the theme's padding is taken off each side.
            label: (w: number) => {
              const start = side + icon + gap;
              return {
                x: (rtl ? side + end : start) - padding,
                y: top + height / 2 - 2 * padding,
                w: w - start - side - end + 2 * padding,
                h: 4 * padding,
              };
            },
          },
        },
      ];
    })
  ) as unknown as typeof STEP_TYPE_DEFS;
  return defineSteps(shaped, { direction: rtl ? 'RL' : 'LR', labels });
}

/** A type's fields, for the inspector. */
export function fieldsOf(
  stepTypes: OrderStepTypes,
  stepType: StepTypeName
): readonly Field[] {
  return stepTypes.byName[stepType].data.fields;
}

/** Whether a step is turned off: a run passes over it. */
export function isOff(node: { meta?: Record<string, unknown> }): boolean {
  return node.meta?.off === true;
}
