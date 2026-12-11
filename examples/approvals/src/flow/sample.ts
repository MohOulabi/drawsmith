// The flow the page opens: an expense request routed by its amount; over
// the limit, an approval by a person and a budget check run side by side
// with a reminder on a timer, a join waits for both answers, and the
// result is recorded. Under the limit it is recorded at once. It reads
// the way its words do: the request, the rule and the record along the
// top, the line under the limit running straight between them, and the
// branches over the limit below, from the split to the join. In English
// or in Arabic, the Arabic one reading from the right. `unfinished`
// leaves the record out, for a flow to finish by hand.

import type { DiagramDoc, DiagramEdge, DiagramNode } from '@drawsmith/core';
import type { StepSettings } from '@drawsmith/workflow';
import { arabicNumber } from '@/lib/arabic-count';
import {
  type ApprovalStepTypes,
  approvalStepTypes,
  KIND,
  STEP_SIZE,
} from './step-types';
import { type Lang, type StepTypeName, WORDS } from './words';

// Six columns must fit the canvas the editor leaves beside its lists and
// inspector at a size the labels can be read at, so the steps stand close:
// a line between two is a short arrow, never a long run.
const COLUMN = STEP_SIZE.w + 40;
const ROW = STEP_SIZE.h + 28;
/** The last column, which the Arabic flow mirrors about. */
const LAST = 5;

const NAMES = {
  en: {
    request: 'Expense request',
    route: 'Over 1,000?',
    parallel: 'Ask and check',
    approve: 'Manager approves',
    check: 'Budget check',
    reminder: 'Remind the manager',
    join: 'Both answers',
    record: 'Record the result',
    who: 'Huda',
    what: 'a laptop',
    approver: 'Omar',
    ledger: 'Expenses',
  },
  ar: {
    request: 'طلب مصروف',
    route: `أكثر من ${arabicNumber(1000)}؟`,
    parallel: 'اسأل وافحص',
    approve: 'موافقة المدير',
    check: 'فحص الميزانية',
    reminder: 'تذكير المدير',
    join: 'الجوابان',
    record: 'تسجيل النتيجة',
    who: 'هدى',
    what: 'حاسوب محمول',
    approver: 'عمر',
    ledger: 'المصروفات',
  },
} as const;

/** Where each step stands, by column and row. */
const PLACES: Record<StepTypeName, [number, number]> = {
  request: [0, 0],
  route: [1, 0],
  record: [LAST, 0],
  parallel: [2, 1],
  approve: [3, 1],
  check: [3, 2],
  reminder: [3, 3],
  join: [4, 1],
};

/** Where the flow puts a step of `stepType`, as its box's corner in canvas
 *  units: the place a step added by hand belongs too. */
export function placeOf(
  stepType: StepTypeName,
  lang: Lang
): { x: number; y: number } {
  const [x, y] = PLACES[stepType];
  return {
    x: lang === 'ar' ? (LAST - x) * COLUMN : x * COLUMN,
    y: y * ROW,
  };
}

/** One step of its type, as the type makes a new one (its icon and its
 *  look), at its place. */
function step(
  types: ApprovalStepTypes,
  stepType: StepTypeName,
  label: string,
  settings: StepSettings = {}
): DiagramNode {
  return {
    id: stepType,
    ...types.newStep(stepType, {
      label,
      ...placeOf(stepType, types.direction === 'RL' ? 'ar' : 'en'),
      ...(Object.keys(settings).length ? { meta: { settings } } : {}),
    }),
  };
}

function line(
  id: string,
  from: string,
  fromPort: string,
  to: string,
  toPort: string
): DiagramEdge {
  return { id, from, fromPort, to, toPort };
}

/** The approval flow, whole or `unfinished`. */
export function sampleFlow(
  lang: Lang,
  { unfinished = false, amount = 2400 } = {}
): DiagramDoc {
  const w = NAMES[lang];
  const types = approvalStepTypes(lang === 'ar', WORDS[lang].labels);
  const nodes = [
    step(types, 'request', w.request, { who: w.who, amount, what: w.what }),
    step(types, 'route', w.route, { limit: 1000 }),
    step(types, 'parallel', w.parallel),
    step(types, 'approve', w.approve, { approver: w.approver }),
    step(types, 'check', w.check, { budget: 5000 }),
    step(types, 'reminder', w.reminder, { seconds: 2, to: w.approver }),
    step(types, 'join', w.join),
    ...(unfinished
      ? []
      : [step(types, 'record', w.record, { ledger: w.ledger })]),
  ];
  const edges = [
    line('request-route', 'request', 'out', 'route', 'in'),
    line('route-parallel', 'route', 'over', 'parallel', 'in'),
    line('parallel-approve', 'parallel', 'branches', 'approve', 'in'),
    line('parallel-check', 'parallel', 'branches', 'check', 'in'),
    line('parallel-reminder', 'parallel', 'branches', 'reminder', 'in'),
    line('approve-join', 'approve', 'decision', 'join', 'decision'),
    line('check-join', 'check', 'result', 'join', 'check'),
    ...(unfinished
      ? []
      : [
          line('join-record', 'join', 'out', 'record', 'in'),
          line('route-record', 'route', 'under', 'record', 'in'),
        ]),
  ];
  return {
    version: 1,
    // A document of the flow's kind, which the editor is given.
    kind: KIND,
    direction: lang === 'ar' ? 'RL' : 'LR',
    nodes,
    edges,
  };
}
