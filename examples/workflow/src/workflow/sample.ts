// The workflows the page opens: an order's way from being placed to being
// shipped or cancelled, in English or Arabic, and a large one made up for
// timing a run.

import type { DiagramDoc, DiagramEdge, DiagramNode } from '@drawsmith/core';
import type { StepSettings } from '@drawsmith/workflow';
import { STEP_SIZE, type StepTypeName } from './step-types';

/** One step, placed at column `x` and row `y` of a grid. */
function step(
  id: string,
  stepType: StepTypeName,
  label: string,
  at: [number, number],
  settings: StepSettings
): DiagramNode {
  return {
    id,
    shape: `custom:${stepType}`,
    label,
    x: at[0] * (STEP_SIZE.w + 72),
    y: at[1] * (STEP_SIZE.h + 40),
    ...STEP_SIZE,
    meta: { settings },
  };
}

function line(
  id: string,
  from: string,
  fromPort: string,
  to: string
): DiagramEdge {
  return { id, from, fromPort, to, toPort: 'in' };
}

const WORDS = {
  en: {
    placed: 'Order placed',
    stock: 'Stock check',
    question: 'Is it in stock?',
    payment: 'Take payment',
    service: 'Payments',
    task: 'Charge the card',
    restock: 'Wait for stock',
    reason: 'for the stock to arrive',
    shipped: 'Order shipped',
    cancelled: 'Order cancelled',
    source: 'Shop',
  },
  ar: {
    placed: 'وصول طلب',
    stock: 'فحص المخزون',
    question: 'هل المنتج متوفر؟',
    payment: 'تحصيل الدفع',
    service: 'المدفوعات',
    task: 'خصم المبلغ من البطاقة',
    restock: 'انتظار المخزون',
    reason: 'حتى يصل المخزون',
    shipped: 'شحن الطلب',
    cancelled: 'إلغاء الطلب',
    source: 'المتجر',
  },
} as const;

/** The order workflow. The Arabic one reads from the right. */
export function sampleWorkflow(lang: 'en' | 'ar'): DiagramDoc {
  const w = WORDS[lang];
  const nodes = [
    step('placed', 'trigger', w.placed, [0, 1], {
      event: 'order',
      source: w.source,
    }),
    step('stock', 'condition', w.stock, [1, 1], {
      question: w.question,
      chance: 70,
    }),
    step('payment', 'action', w.payment, [2, 0], {
      service: w.service,
      task: w.task,
      fails: 'sometimes',
    }),
    step('restock', 'wait', w.restock, [2, 2], {
      seconds: 2,
      reason: w.reason,
    }),
    step('shipped', 'end', w.shipped, [3, 0], { outcome: 'success' }),
    step('cancelled', 'end', w.cancelled, [3, 1], { outcome: 'cancelled' }),
  ];
  // Read from the right: the same columns, the other way round.
  if (lang === 'ar')
    for (const n of nodes) n.x = 3 * (STEP_SIZE.w + 72) - (n.x ?? 0);
  return {
    version: 1,
    // A document of the workflow's kind, which the editor is given.
    kind: 'custom:workflow',
    direction: lang === 'ar' ? 'RL' : 'LR',
    nodes,
    edges: [
      line('placed-stock', 'placed', 'next', 'stock'),
      line('stock-payment', 'stock', 'yes', 'payment'),
      line('stock-restock', 'stock', 'no', 'restock'),
      line('restock-stock', 'restock', 'next', 'stock'),
      line('payment-shipped', 'payment', 'done', 'shipped'),
      line('payment-cancelled', 'payment', 'failed', 'cancelled'),
    ],
  };
}

/** `chains` triggers, each heading a run of conditions, actions and waits
 *  `length` steps long, ending in an end: `chains * length` steps that
 *  run side by side. Each condition's no goes to its chain's end. */
export function largeWorkflow(chains = 20, length = 10): DiagramDoc {
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const middle: StepTypeName[] = ['action', 'condition', 'wait'];
  for (let c = 0; c < chains; c++)
    for (let i = 0; i < length; i++) {
      const id = `s${c}-${i}`;
      const stepType: StepTypeName =
        i === 0
          ? 'trigger'
          : i === length - 1
            ? 'end'
            : (middle[i % 3] as StepTypeName);
      const settings: StepSettings =
        stepType === 'condition'
          ? { question: 'Go on?', chance: 100 }
          : stepType === 'wait'
            ? { seconds: 1, reason: 'a moment' }
            : {};
      nodes.push(
        step(id, stepType, `Step ${c + 1}.${i + 1}`, [i, c], settings)
      );
      if (i > 0) {
        const prev = middle[(i - 1) % 3];
        const port =
          i === 1
            ? 'next'
            : prev === 'action'
              ? 'done'
              : prev === 'condition'
                ? 'yes'
                : 'next';
        edges.push(line(`l${c}-${i}`, `s${c}-${i - 1}`, port, id));
      }
      // A condition's other branch goes straight to the chain's end, so
      // the rules find nothing missing and the workflow can run.
      if (stepType === 'condition')
        edges.push(line(`n${c}-${i}`, id, 'no', `s${c}-${length - 1}`));
    }
  return {
    version: 1,
    kind: 'custom:workflow',
    direction: 'LR',
    nodes,
    edges,
  };
}
