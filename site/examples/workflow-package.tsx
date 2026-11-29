'use client';

import { createTheme } from '@drawsmith/core/svg';
import {
  Canvas,
  EditorRoot,
  useDiagramStore,
  useMarks,
} from '@drawsmith/react/edit';
import { defineStepKinds, hasStart, runStepRules } from '@drawsmith/workflow';
import { eventMarks, RUN_MARKS, runWorkflow } from '@drawsmith/workflow/run';
import '@drawsmith/workflow/run.css';

const kinds = defineStepKinds(
  {
    trigger: { outs: [{ name: 'next', maxEdges: 1 }] },
    condition: {
      ins: [{ name: 'in' }],
      outs: [
        { name: 'yes', maxEdges: 1, required: true },
        { name: 'no', maxEdges: 1, required: true },
      ],
      settings: { min: 100 },
    },
    end: { ins: [{ name: 'in' }] },
  },
  {
    labels: {
      kinds: { trigger: 'Trigger', condition: 'Condition', end: 'End' },
    },
  }
);
const RULES = [...kinds.pack.rules, hasStart(kinds)];
const THEME = createTheme({ marks: RUN_MARKS });
const DOC = {
  version: 1,
  kind: 'flowchart',
  direction: 'LR',
  nodes: [
    { id: 'a', ...kinds.newStep('trigger'), x: 0, y: 0 },
    { id: 'b', ...kinds.newStep('condition'), x: 260, y: 0 },
    { id: 'c', ...kinds.newStep('end', { label: 'Big' }), x: 520, y: -60 },
    { id: 'd', ...kinds.newStep('end', { label: 'Small' }), x: 520, y: 60 },
  ],
  edges: [
    { id: 'e1', from: 'a', fromPort: 'next', to: 'b', toPort: 'in' },
    { id: 'e2', from: 'b', fromPort: 'yes', to: 'c', toPort: 'in' },
    { id: 'e3', from: 'b', fromPort: 'no', to: 'd', toPort: 'in' },
  ],
};

function RunButton() {
  const store = useDiagramStore();
  const marks = useMarks();
  function run() {
    const doc = store.getState().doc;
    const found = runStepRules(doc, RULES);
    if (found.length) return alert(found.map(f => f.message).join('\n'));
    marks.set({});
    runWorkflow(
      kinds,
      doc,
      {
        trigger: ({ initial }) => ({ next: initial }),
        condition: ({ values, settings }) =>
          Number(values.in) >= Number(settings.min)
            ? { yes: values.in }
            : { no: values.in },
        end: () => {},
      },
      { initial: 250, onEvent: event => marks.update(eventMarks(event)) }
    );
  }
  return (
    <button type='button' onClick={run}>
      Run
    </button>
  );
}

export function Builder() {
  return (
    <EditorRoot
      defaultDoc={DOC}
      theme={THEME}
      shapes={kinds.pack.shapes}
      rules={RULES}
      canConnect={kinds.canConnect}
    >
      <Canvas />
      <RunButton />
    </EditorRoot>
  );
}
