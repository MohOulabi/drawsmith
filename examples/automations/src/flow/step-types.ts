// The app's nine step types, as data for `defineSteps`, kept under the
// namespace `automations`: their shapes are `custom:automations/<type>`
// and a workflow is a document of the kind `custom:workflow/automations`.
// Lines carry one of two types. `data` is the record a run passes along,
// and `message` is text ready to send, which only a Compose step makes
// and only a Notify step takes, so a notify fed raw data is refused with
// a reason while the line is drawn.

import type { DiagramNode } from '@drawsmith/core';
import {
  defineSteps,
  type StepType,
  type StepTypes,
  type WorkflowLabels,
} from '@drawsmith/workflow';

/** Every step card is drawn this size, in canvas units. */
export const STEP_SIZE = { w: 248, h: 84 } as const;
const SHAPE = { size: STEP_SIZE };

/** One setting as the side panel edits it. */
export type Field =
  | { key: string; label: string; type: 'text'; mono?: boolean }
  | { key: string; label: string; type: 'long'; mono?: boolean }
  | {
      key: string;
      label: string;
      type: 'number';
      min: number;
      max: number;
      unit?: string;
    }
  | {
      key: string;
      label: string;
      type: 'choice';
      choices: readonly string[];
    };

/** Which family a step belongs to: it picks the icon tile's look. */
export type Family = 'trigger' | 'action' | 'logic' | 'person';

/** What the app keeps about each type beside its ports. */
export interface StepData {
  family: Family;
  /** One line on what a step of the type does, for the add menu. */
  blurb: string;
  fields: readonly Field[];
}

const TYPES = {
  webhook: {
    outs: [{ name: 'event', type: 'data', maxEdges: 1 }],
    settings: { method: 'POST', path: '/hooks/orders' },
    shape: SHAPE,
    data: {
      family: 'trigger',
      blurb: 'Starts when another service calls a URL.',
      fields: [
        {
          key: 'method',
          label: 'Method',
          type: 'choice',
          choices: ['POST', 'PUT'],
        },
        { key: 'path', label: 'Path', type: 'text', mono: true },
      ],
    },
  },
  schedule: {
    outs: [{ name: 'tick', type: 'data', maxEdges: 1 }],
    settings: { every: 'Monday', at: '09:00', zone: 'UTC' },
    shape: SHAPE,
    data: {
      family: 'trigger',
      blurb: 'Starts on a timetable.',
      fields: [
        {
          key: 'every',
          label: 'Every',
          type: 'choice',
          choices: ['day', 'Monday', 'Friday', 'month'],
        },
        { key: 'at', label: 'At', type: 'text', mono: true },
        { key: 'zone', label: 'Time zone', type: 'text' },
      ],
    },
  },
  http: {
    ins: [{ name: 'in', accepts: 'data', maxEdges: 2 }],
    outs: [{ name: 'response', type: 'data', maxEdges: 1 }],
    settings: { method: 'GET', url: '/v1/orders/{{order.id}}', retries: 2 },
    shape: SHAPE,
    data: {
      family: 'action',
      blurb: 'Calls an API and passes on its answer.',
      fields: [
        {
          key: 'method',
          label: 'Method',
          type: 'choice',
          choices: ['GET', 'POST', 'PUT', 'DELETE'],
        },
        { key: 'url', label: 'URL', type: 'text', mono: true },
        {
          key: 'retries',
          label: 'Retries',
          type: 'number',
          min: 0,
          max: 5,
          unit: 'times',
        },
      ],
    },
  },
  condition: {
    ins: [{ name: 'in', accepts: 'data', maxEdges: 1 }],
    outs: [
      { name: 'yes', type: 'data', maxEdges: 1, required: true, at: 0.3 },
      { name: 'no', type: 'data', maxEdges: 1, required: true, at: 0.7 },
    ],
    settings: { field: 'order.total', op: '>', value: 1000 },
    shape: SHAPE,
    data: {
      family: 'logic',
      blurb: 'Goes one way or the other on a value.',
      fields: [
        { key: 'field', label: 'Field', type: 'text', mono: true },
        {
          key: 'op',
          label: 'Is',
          type: 'choice',
          choices: ['>', '>=', '<', '=', '!='],
        },
        { key: 'value', label: 'Value', type: 'text', mono: true },
      ],
    },
  },
  delay: {
    ins: [{ name: 'in', accepts: 'data', maxEdges: 1 }],
    outs: [{ name: 'next', type: 'data', maxEdges: 1 }],
    settings: { wait: '3 days', seconds: 2 },
    shape: SHAPE,
    data: {
      family: 'logic',
      blurb: 'Waits before going on.',
      fields: [
        { key: 'wait', label: 'Wait', type: 'text' },
        {
          key: 'seconds',
          label: 'In a test run',
          type: 'number',
          min: 0,
          max: 10,
          unit: 's',
        },
      ],
    },
  },
  transform: {
    ins: [{ name: 'in', accepts: 'data', maxEdges: 1 }],
    outs: [{ name: 'out', type: 'data', maxEdges: 1 }],
    settings: { keep: 'invoice.id, invoice.amount, customer.id' },
    shape: SHAPE,
    data: {
      family: 'logic',
      blurb: 'Keeps only the fields named.',
      fields: [{ key: 'keep', label: 'Keep fields', type: 'long', mono: true }],
    },
  },
  compose: {
    ins: [{ name: 'in', accepts: 'data', maxEdges: 1 }],
    outs: [{ name: 'message', type: 'message' }],
    settings: { template: 'Order {{order.id}} is confirmed.' },
    shape: SHAPE,
    data: {
      family: 'action',
      blurb: 'Writes a message from a template.',
      fields: [
        { key: 'template', label: 'Template', type: 'long', mono: true },
      ],
    },
  },
  approval: {
    ins: [{ name: 'in', accepts: 'data', maxEdges: 1 }],
    outs: [
      // Rejected leaves on the left and approved on the right, so the
      // way on reads to the right as a condition's no does.
      { name: 'rejected', type: 'data', maxEdges: 1, required: true, at: 0.3 },
      { name: 'approved', type: 'data', maxEdges: 1, required: true, at: 0.7 },
    ],
    settings: { approver: 'Finance lead', question: 'Capture this payment?' },
    shape: SHAPE,
    data: {
      family: 'person',
      blurb: 'Holds the run until a person answers.',
      fields: [
        { key: 'approver', label: 'Approver', type: 'text' },
        { key: 'question', label: 'Question', type: 'long' },
      ],
    },
  },
  notify: {
    ins: [{ name: 'in', accepts: 'message' }],
    settings: { channel: 'email', to: 'the customer' },
    shape: SHAPE,
    data: {
      family: 'action',
      blurb: 'Sends a message by email, chat or text.',
      fields: [
        {
          key: 'channel',
          label: 'Channel',
          type: 'choice',
          choices: ['email', 'chat', 'text'],
        },
        { key: 'to', label: 'To', type: 'text' },
      ],
    },
  },
} as const satisfies Record<string, StepType & { data: StepData }>;

export type AutomationTypes = typeof TYPES;
export type StepTypeName = keyof AutomationTypes & string;
export type AutomationStepTypes = StepTypes<AutomationTypes>;

/** The types in the order the add menu lists them. */
export const STEP_TYPE_NAMES = Object.keys(TYPES) as StepTypeName[];

/** The namespace the shapes, the kind and its rules are kept under. */
export const NAMESPACE = 'automations';
/** The kind every workflow document of the app carries. */
export const KIND = `custom:workflow/${NAMESPACE}`;

/** Each type's name as people read it. */
export const TYPE_WORDS: Record<StepTypeName, string> = {
  webhook: 'Webhook',
  schedule: 'Schedule',
  http: 'HTTP request',
  condition: 'Condition',
  delay: 'Delay',
  transform: 'Transform',
  compose: 'Compose message',
  approval: 'Approval',
  notify: 'Notify',
};

/** The package's words in the app's voice. A port's words are what it
 *  carries, so a refused line says what one end needs and the other
 *  gives. */
export const LABELS: Partial<WorkflowLabels> = {
  kind: 'Automation',
  stepTypes: TYPE_WORDS,
  ports: {
    'notify.in': 'a message',
    'compose.message': 'a message',
    message: 'a message',
    in: 'data',
    event: 'data',
    tick: 'data',
    response: 'data',
    yes: 'data',
    no: 'data',
    next: 'data',
    out: 'data',
    approved: 'data',
    rejected: 'data',
  },
  refusals: {
    itself: () => 'A step cannot feed itself.',
    'into-start': a => `${a.to} is a trigger: runs start there.`,
    'out-of-final': a => `${a.from} is the last step of its path.`,
    direction: () => 'Draw from a step’s output to another step’s input.',
    type: a =>
      a.toPort === 'a message'
        ? `${a.to} sends a message, and ${a.from} gives data. Put a Compose message step between them.`
        : `${a.to} needs data, and ${a.from} gives a message.`,
    full: a =>
      a.full === 'to'
        ? `${a.to} takes no more inputs.`
        : `That output of ${a.from} is already connected.`,
    loop: () => 'That line would close a loop.',
  },
  findings: {
    'no-start': () => 'Add a trigger: a workflow starts at one.',
    unreachable: a => `Nothing leads to ${a.step}.`,
    'port-unconnected': a => `${a.step} has an output with no line.`,
  },
};

/** The types, made once for the app. The flow reads from top to bottom. */
export function automationStepTypes(): AutomationStepTypes {
  return defineSteps(TYPES, {
    namespace: NAMESPACE,
    direction: 'TB',
    loops: 'none',
    labels: LABELS,
  });
}

/** The words an out shows beside it on the card, by its name. */
export const OUT_WORDS: Record<string, string> = {
  yes: 'Yes',
  no: 'No',
  approved: 'Approved',
  rejected: 'Rejected',
};

/** One line on what a step is set to do, for its card. */
export function summaryOf(
  stepTypes: AutomationStepTypes,
  node: DiagramNode
): string {
  const type = stepTypes.typeOf(node);
  const s = stepTypes.settingsOf(node);
  switch (type) {
    case 'webhook':
      return `${s.method} ${s.path}`;
    case 'schedule':
      return `Every ${s.every} at ${s.at} ${s.zone}`;
    case 'http':
      return `${s.method} ${s.url}`;
    case 'condition':
      return `If ${s.field} ${s.op} ${s.value}`;
    case 'delay':
      return `Wait ${s.wait}`;
    case 'transform':
      return `Keep ${s.keep}`;
    case 'compose':
      return String(s.template);
    case 'approval':
      return `Ask ${s.approver}`;
    case 'notify':
      return `${channelWord(String(s.channel))} ${s.to}`;
    default:
      return '';
  }
}

function channelWord(channel: string): string {
  if (channel === 'chat') return 'Post to';
  if (channel === 'text') return 'Text';
  return 'Email';
}

/** A type's fields, for the side panel. */
export function fieldsOf(
  stepTypes: AutomationStepTypes,
  type: StepTypeName
): readonly Field[] {
  return stepTypes.byName[type].data.fields;
}
