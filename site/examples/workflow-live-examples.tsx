'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { useState } from 'react';
import { WorkflowEditor as BuilderEditor } from './workflow-builder/app/workflow/workflow-editor';
import firstFlow from './workflow-builder/workflow/order-flow.json';
import { WorkflowEditor as ConnectionsEditor } from './workflow-connections/app/workflow/workflow-editor';
import { WorkflowEditor as LiveEditor } from './workflow-live/app/workflow/workflow-editor';
import { handlers as liveHandlers } from './workflow-live/workflow/handlers';
import { WorkflowEditor as RunEditor } from './workflow-run/app/workflow/workflow-editor';
import { handlers as runHandlers } from './workflow-run/workflow/handlers';
import { WorkflowEditor as SaveEditor } from './workflow-save/app/workflow/workflow-editor';
import { WorkflowEditor as StepsEditor } from './workflow-steps/app/workflow/workflow-editor';
import stockFlow from './workflow-steps/workflow/order-flow.json';

/* The workflow guides' examples, each the editor of its page given the
   order flow its page reads, as the page's server would hand it over.
   The save page's saves are answered in the page. */
const FIRST = coerceDoc(firstFlow).doc;
const WITH_STOCK = coerceDoc(stockFlow).doc;

/* A switch of the docs page's own: while it is on, Take payment throws
   after its work, as a declined card would, so the reader sees a failed
   step and a failed run. The page's handlers are wrapped once here, and
   the shown files stay as the reader writes them. */
const payment = { fails: false };
type Action = NonNullable<typeof runHandlers.action>;
for (const set of [runHandlers, liveHandlers] as unknown as {
  action?: Action;
}[]) {
  const action = set.action;
  if (!action) continue;
  set.action = async (call: Parameters<Action>[0]) => {
    const out = await action(call);
    if (payment.fails && call.step.label === 'Take payment')
      throw new Error('the card was declined.');
    return out;
  };
}

function PaymentFails() {
  const [fails, setFails] = useState(payment.fails);
  return (
    <div className='example-controls'>
      <button
        type='button'
        aria-pressed={fails}
        onClick={() => {
          payment.fails = !fails;
          setFails(!fails);
        }}
      >
        Make Take payment fail
      </button>
    </div>
  );
}

export function WorkflowBuilderLive() {
  return <BuilderEditor initialDoc={FIRST} />;
}
export function WorkflowRunLive() {
  return (
    <div>
      <PaymentFails />
      <RunEditor initialDoc={FIRST} />
    </div>
  );
}
export function WorkflowStepsLive() {
  return <StepsEditor initialDoc={WITH_STOCK} />;
}
export function WorkflowConnectionsLive() {
  return <ConnectionsEditor initialDoc={WITH_STOCK} />;
}
export function WorkflowLiveLive() {
  return (
    <div>
      <PaymentFails />
      <LiveEditor initialDoc={WITH_STOCK} />
    </div>
  );
}
export function WorkflowSaveLive() {
  return <SaveEditor initialDoc={WITH_STOCK} />;
}
