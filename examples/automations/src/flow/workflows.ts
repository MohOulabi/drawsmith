// The three workflows the app opens with, each a document of the app's
// kind, placed by hand on a grid that reads from top to bottom, and the
// record a run of each starts from.

import type { DiagramDoc, DiagramEdge, DiagramNode } from '@drawsmith/core';
import type { StepSettings } from '@drawsmith/workflow';
import { KIND, NAMESPACE, STEP_SIZE, type StepTypeName } from './step-types';

/** One workflow the app offers. */
export interface Workflow {
  id: string;
  name: string;
  /** One sentence on what it is for. */
  about: string;
  /** What its trigger receives in a test run. */
  initial: Record<string, unknown>;
  doc: DiagramDoc;
}

const COLUMN = STEP_SIZE.w + 48;
const ROW = STEP_SIZE.h + 52;

/** One step at column `c` and row `r` of the grid. */
function step(
  id: string,
  type: StepTypeName,
  label: string,
  [c, r]: [number, number],
  settings: StepSettings
): DiagramNode {
  return {
    id,
    shape: `custom:${NAMESPACE}/${type}`,
    label,
    x: c * COLUMN,
    y: r * ROW,
    ...STEP_SIZE,
    meta: { settings },
  };
}

/** A line from `from`'s out `fromPort` into `to`'s first in. */
function line(from: string, fromPort: string, to: string): DiagramEdge {
  return { id: `${from}-${to}`, from, fromPort, to, toPort: 'in' };
}

function workflowDoc(nodes: DiagramNode[], edges: DiagramEdge[]): DiagramDoc {
  return {
    version: 1,
    kind: KIND,
    direction: 'TB',
    nodes,
    edges,
    meta: { editor: { grid: 'dots', gridSize: 24 } },
  };
}

function newOrder(): Workflow {
  return {
    id: 'new-order',
    name: 'New order',
    about:
      'Takes each order from the shop, holds large ones for a finance review, captures the payment and tells the customer.',
    initial: { order: { id: 'ORD-20931' }, source: 'storefront' },
    doc: workflowDoc(
      [
        step('placed', 'webhook', 'Order placed', [1, 0], {
          method: 'POST',
          path: '/hooks/orders',
        }),
        step('fetch', 'http', 'Fetch order', [1, 1], {
          method: 'GET',
          url: '/v1/orders/{{order.id}}',
          retries: 2,
        }),
        step('large', 'condition', 'Total over 1,000?', [1, 2], {
          field: 'order.total',
          op: '>',
          value: 1000,
        }),
        step('review', 'approval', 'Finance review', [0, 3], {
          approver: 'Finance lead',
          question: 'Capture a payment over 1,000 EUR for this order?',
        }),
        step('capture', 'http', 'Capture payment', [1, 4], {
          method: 'POST',
          url: '/v1/payments/capture',
          retries: 2,
        }),
        step('receipt', 'compose', 'Receipt', [1, 5], {
          template:
            'Thanks! Order {{order.id}} is paid: {{order.total}} {{order.currency}}.',
        }),
        step('email', 'notify', 'Email the receipt', [1, 6], {
          channel: 'email',
          to: 'the customer',
        }),
        step('orders', 'notify', 'Post to #orders', [2, 6], {
          channel: 'chat',
          to: '#orders',
        }),
        step('hold', 'compose', 'On-hold note', [0, 4], {
          template:
            'Order {{order.id}} is on hold while we check the payment. We will write again soon.',
        }),
        step('tell', 'notify', 'Email the customer', [0, 5], {
          channel: 'email',
          to: 'the customer',
        }),
      ],
      [
        line('placed', 'event', 'fetch'),
        line('fetch', 'response', 'large'),
        line('large', 'yes', 'review'),
        line('large', 'no', 'capture'),
        line('review', 'approved', 'capture'),
        line('review', 'rejected', 'hold'),
        line('capture', 'response', 'receipt'),
        line('receipt', 'message', 'email'),
        line('receipt', 'message', 'orders'),
        line('hold', 'message', 'tell'),
      ]
    ),
  };
}

function failedPayment(): Workflow {
  return {
    id: 'failed-payment',
    name: 'Failed payment follow-up',
    about:
      'When a renewal fails, waits, tries the card again, and asks the account manager before pausing the plan.',
    initial: {
      invoice: { id: 'INV-7781', amount: 49, currency: 'EUR' },
      customer: { id: 'cus_41823', plan: 'Team' },
      reason: 'card_expired',
    },
    doc: workflowDoc(
      [
        step('failed', 'webhook', 'Payment failed', [1, 0], {
          method: 'POST',
          path: '/hooks/billing',
        }),
        step('pick', 'transform', 'Pick invoice fields', [1, 1], {
          keep: 'invoice.id, invoice.amount, invoice.currency, customer.id, customer.plan',
        }),
        step('later', 'delay', 'Wait 3 days', [1, 2], {
          wait: '3 days',
          seconds: 2,
        }),
        step('retry', 'http', 'Retry the charge', [1, 3], {
          method: 'POST',
          url: '/v1/charges/retry',
          retries: 1,
        }),
        step('paid', 'condition', 'Charge went through?', [1, 4], {
          field: 'charge.status',
          op: '=',
          value: 'succeeded',
        }),
        step('thanks', 'compose', 'Thank-you note', [2, 5], {
          template:
            'Your card went through. Invoice {{invoice.id}} is paid, thank you.',
        }),
        step('thanked', 'notify', 'Email the customer', [2, 6], {
          channel: 'email',
          to: 'the customer',
        }),
        step('ask', 'approval', 'Pause the plan?', [0, 5], {
          approver: 'Account manager',
          question:
            'The card was declined again. Pause this customer’s plan until it is updated?',
        }),
        step('pause', 'http', 'Pause the plan', [1, 6], {
          method: 'POST',
          url: '/v1/subscriptions/{{customer.id}}/pause',
          retries: 0,
        }),
        step('remind', 'compose', 'Card reminder', [0, 6], {
          template:
            'Your {{customer.plan}} plan renewal failed: {{charge.code}}. Please update your card.',
        }),
        step('text', 'notify', 'Text the customer', [0, 7], {
          channel: 'text',
          to: 'the customer',
        }),
      ],
      [
        line('failed', 'event', 'pick'),
        line('pick', 'out', 'later'),
        line('later', 'next', 'retry'),
        line('retry', 'response', 'paid'),
        line('paid', 'yes', 'thanks'),
        line('paid', 'no', 'ask'),
        line('thanks', 'message', 'thanked'),
        line('ask', 'approved', 'pause'),
        line('ask', 'rejected', 'remind'),
        line('remind', 'message', 'text'),
      ]
    ),
  };
}

function weeklyReport(): Workflow {
  return {
    id: 'weekly-report',
    name: 'Weekly report',
    about:
      'Every Monday morning, pulls last week’s sales, sums them by region and sends one summary to two places.',
    initial: {},
    doc: workflowDoc(
      [
        step('monday', 'schedule', 'Monday morning', [1, 0], {
          every: 'Monday',
          at: '09:00',
          zone: 'UTC',
        }),
        step('sales', 'http', 'Query sales', [1, 1], {
          method: 'GET',
          url: '/v1/reports/sales?range=7d',
          retries: 2,
        }),
        step('regions', 'transform', 'Keep the totals', [1, 2], {
          keep: 'sales.week, sales.regions',
        }),
        step('summary', 'compose', 'Write the summary', [1, 3], {
          template:
            'Week {{sales.week}}. North {{sales.regions.0.revenue}}, South {{sales.regions.1.revenue}}, West {{sales.regions.2.revenue}} EUR.',
        }),
        step('leads', 'notify', 'Post to #leadership', [0.5, 4], {
          channel: 'chat',
          to: '#leadership',
        }),
        step('finance', 'notify', 'Email finance', [1.5, 4], {
          channel: 'email',
          to: 'the finance team',
        }),
      ],
      [
        line('monday', 'tick', 'sales'),
        line('sales', 'response', 'regions'),
        line('regions', 'out', 'summary'),
        line('summary', 'message', 'leads'),
        line('summary', 'message', 'finance'),
      ]
    ),
  };
}

/** The workflows, fresh each call. */
export function sampleWorkflows(): Workflow[] {
  return [newOrder(), failedPayment(), weeklyReport()];
}
