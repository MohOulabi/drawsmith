// A small workflow's steps, after the workflow example in this repository
// (examples/workflow), cut to what the landing page shows: four types of
// step as shapes of the host's own with named points, the lines the
// workflow allows, how a run's states look as marks, and one run played
// as marks at fixed times. Nothing here knows React.

import type { Marks } from '@drawsmith/core';
import {
  DEFAULT_CORNERS,
  type DiagramDoc,
  type DiagramNode,
  type Id,
  type ShapeDefinition,
} from '@drawsmith/core';
import type { CanConnect } from '@drawsmith/core/edit';
import type { MarkStyle } from '@drawsmith/core/theme';
import type { Copy, Lang } from './copy';

export const STEP_TYPES = ['trigger', 'condition', 'action', 'end'] as const;
export type StepType = (typeof STEP_TYPES)[number];

/** Every step is drawn this size, in canvas units. */
const STEP = { w: 176, h: 68 } as const;

/** The point a line arrives at, and the points lines leave from. */
export const INPUT = 'in';
export const OUTPUTS: Record<StepType, readonly string[]> = {
  trigger: ['next'],
  condition: ['yes', 'no'],
  action: ['next'],
  end: [],
};

/** The type of a node, from its shape `custom:<type>`. */
export function typeOf(node: DiagramNode | undefined): StepType | undefined {
  const name = node?.shape?.replace(/^custom:/, '');
  return (STEP_TYPES as readonly string[]).includes(name ?? '')
    ? (name as StepType)
    : undefined;
}

/** The four types as shapes: a box with the theme's soft corners, the
 *  input on the side the flow comes from and the outputs on the other,
 *  mirrored for a page that reads from the right. */
export function stepShapes(rtl: boolean): ShapeDefinition[] {
  const [inX, outX] = rtl ? [1, 0] : [0, 1];
  const [inDir, outDir] = rtl
    ? (['right', 'left'] as const)
    : (['left', 'right'] as const);
  return STEP_TYPES.map(stepType => {
    const outputs = OUTPUTS[stepType];
    return {
      name: `custom:${stepType}`,
      size: STEP,
      standIn: stepType === 'condition' ? 'diamond' : 'rect',
      outline: (w, h, _node, c = DEFAULT_CORNERS) => {
        const r = c.rect;
        return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
      },
      ports: [
        ...(stepType === 'trigger'
          ? []
          : [{ name: INPUT, x: inX, y: 0.5, dir: inDir }]),
        ...outputs.map((name, i) => ({
          name,
          x: outX,
          y: outputs.length === 1 ? 0.5 : 0.34 + 0.32 * i,
          dir: outDir,
        })),
      ],
    };
  });
}

/** The workflow: an order comes in, stock is checked, the card is charged
 *  or the item back-ordered, and the order ships. */
export function sampleFlow(t: Copy, lang: Lang): DiagramDoc {
  const rtl = lang === 'ar';
  const s = t.flow.steps;
  const x = (left: number) => (rtl ? 832 - left - STEP.w : left);
  const step = (
    id: Id,
    stepType: StepType,
    label: string,
    left: number,
    top: number
  ): DiagramNode => ({
    id,
    shape: `custom:${stepType}`,
    label,
    x: x(left),
    y: top,
    ...STEP,
  });
  const line = (id: Id, from: Id, fromPort: string, to: Id) => ({
    id,
    from,
    fromPort,
    to,
    toPort: INPUT,
  });
  return {
    version: 1,
    kind: 'flowchart',
    direction: rtl ? 'RL' : 'LR',
    nodes: [
      step('order', 'trigger', s.order, 0, 74),
      step('stock', 'condition', s.stock, 216, 74),
      step('charge', 'action', s.charge, 440, 0),
      step('backorder', 'action', s.backorder, 440, 148),
      step('ship', 'end', s.ship, 656, 74),
    ],
    edges: [
      line('e-order', 'order', 'next', 'stock'),
      { ...line('e-yes', 'stock', 'yes', 'charge'), label: t.flow.yes },
      { ...line('e-no', 'stock', 'no', 'backorder'), label: t.flow.no },
      line('e-charge', 'charge', 'next', 'ship'),
      line('e-back', 'backorder', 'next', 'ship'),
    ],
  };
}

const SIDES = ['top', 'right', 'bottom', 'left'];
const named = (port: string | undefined): boolean =>
  port !== undefined && !SIDES.includes(port);

/** Which lines the workflow allows, each refusal with its reason. */
export function flowCanConnect(reasons: Copy['flow']['reasons']): CanConnect {
  return ({ from, to, edge, doc, dragging }) => {
    const node = (id: Id) => doc.nodes.find(n => n.id === id);
    const fromType = typeOf(node(from.id));
    const toType = typeOf(node(to.id));
    const no = (reason: string) => ({ allowed: false, reason });
    if (!fromType || !toType) return true;
    if (from.id === to.id) return no(reasons.itself);
    if (toType === 'trigger') return no(reasons.triggerInput);
    if (fromType === 'end') return no(reasons.endOutput);
    // A body or a side's middle for the end being chosen: no reason, so
    // the editor looks for a step's own point there.
    const [chosen, fixed] = dragging === 'to' ? [to, from] : [from, to];
    if (!named(fixed.port)) return no(reasons.outputToInput);
    if (!named(chosen.port)) return false;
    if (!OUTPUTS[fromType].includes(from.port ?? '') || to.port !== INPUT)
      return no(reasons.outputToInput);
    const used = doc.edges.some(
      e => e.from === from.id && e.fromPort === from.port && e.id !== edge?.id
    );
    return used ? no(reasons.outputUsed) : true;
  };
}

/** How a run's states look, in the theme: the step running and the line
 *  being followed in Ochre, heavier; what is done and passed settled in
 *  Terre verte; what was skipped dashed in its own graphite. The hand's
 *  vermilion is kept for what a person does, and a run is not that. The
 *  cards tint their ground and say the state in a word to match (see
 *  `.step-card` in the page's stylesheet). */
export const RUN_MARKS: Readonly<Record<string, MarkStyle>> = {
  running: { color: 'amber', strokeWidth: 2.8 },
  done: { color: 'emerald', strokeWidth: 1.8 },
  skipped: { dash: true },
  flowing: { color: 'amber', strokeWidth: 2.6, dash: true },
  passed: { color: 'emerald', strokeWidth: 1.8 },
};

/** One run, as the marks to set and when, in milliseconds: down the yes
 *  branch, the other one skipped. */
export const RUN: readonly { at: number; marks: Marks }[] = [
  { at: 0, marks: { order: 'running' } },
  { at: 800, marks: { order: 'done', 'e-order': 'flowing' } },
  { at: 1500, marks: { 'e-order': 'passed', stock: 'running' } },
  {
    at: 2300,
    marks: { stock: 'done', 'e-yes': 'flowing', backorder: 'skipped' },
  },
  { at: 3000, marks: { 'e-yes': 'passed', charge: 'running' } },
  { at: 3800, marks: { charge: 'done', 'e-charge': 'flowing' } },
  { at: 4500, marks: { 'e-charge': 'passed', ship: 'running' } },
  { at: 5200, marks: { ship: 'done' } },
];
