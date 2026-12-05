'use client';

import type { DiagramDoc, Id } from '@drawsmith/core';
import { useDiagramStore, useDoc, useMarks } from '@drawsmith/react/edit';
import {
  eventMarks,
  type RunEvent,
  runWorkflow,
  type WorkflowRun,
} from '@drawsmith/workflow/run';
import { useRef, useState } from 'react';
import { Button } from '@/components/lineweight/ui/button';
import { handlers } from '../../workflow/handlers';
import { stepTypes } from '../../workflow/step-types';

function nameOf(doc: DiagramDoc, id: Id): string {
  return doc.nodes.find(node => node.id === id)?.label || id;
}

// [!mark words:13]
function sentence(doc: DiagramDoc, event: RunEvent): string | null {
  if (event.type === 'step-started')
    return `Running ${nameOf(doc, event.step)}.`;
  if (event.type === 'step-failed')
    return `${nameOf(doc, event.step)} failed: ${event.message}`;
  if (event.type === 'ended') {
    if (event.outcome === 'completed') return 'The run is complete.';
    if (event.outcome === 'cancelled') return 'Stopped.';
    if (event.outcome === 'limit') return 'Stopped: too many steps.';
    return null; // [!note A failed run keeps the sentence of the step that failed.]
  }
  return null;
}

export function RunControls() {
  const store = useDiagramStore();
  const marks = useMarks();
  const { doc } = useDoc();
  const run = useRef<WorkflowRun | null>(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  // [!mark ready:8] [!note A step whose type has no ins starts the run.]
  const starts = doc.nodes.filter(
    node =>
      stepTypes.typeOf(node) !== undefined &&
      !stepTypes.portsOf(node).ins.length
  );
  const ready = starts.length
    ? `Ready to run from ${starts.map(node => node.label).join(' and ')}.`
    : 'Add a trigger to run the workflow.';

  // [!mark start:19]
  function start() {
    const drawn = store.getState().doc;
    // [!note Clears the marks of the run before.]
    marks.set({});
    setRunning(true);
    const mine = runWorkflow(stepTypes, drawn, handlers, {
      initial: { order: 'A-1024' },
      onEvent: event => {
        // [!note Each event becomes marks on the steps and lines it is about.]
        marks.update(eventMarks(event));
        const said = sentence(drawn, event);
        if (said) setStatus(said);
      },
    });
    run.current = mine;
    void mine.ended.then(() => {
      if (run.current !== mine) return;
      run.current = null;
      setRunning(false);
    });
  }

  return (
    <div className='flex items-center gap-3 border-t border-rule px-3 py-2'>
      {running ? (
        <Button size='sm' variant='plain' onClick={() => run.current?.cancel()}>
          Stop
        </Button>
      ) : (
        <Button size='sm' onClick={start}>
          Run
        </Button>
      )}
      <p role='status' className='text-meta text-ink-soft'>
        {status ?? ready}
      </p>
    </div>
  );
}
