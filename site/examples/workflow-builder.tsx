'use client';

import type { DiagramDoc } from '@drawsmith/core';
import type { CanConnect } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/svg';
import type { RenderNode } from '@drawsmith/react';
import {
  connectedCopy,
  type EditorExtension,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { NextStep } from '@workflow/ui/next-step';
import {
  ProblemList,
  RunButton,
  RunLog,
  StepItems,
  StepPicker,
} from '@workflow/ui/panels';
import { StepCard } from '@workflow/ui/step-card';
import { NameNewSteps, StepInspector } from '@workflow/ui/step-inspector';
import { WORDS } from '@workflow/words';
import { workflowCanConnect } from '@workflow/workflow/connections';
import { DELETE_STEPS, workflowCommands } from '@workflow/workflow/delete';
import { kindOf, stepShapes } from '@workflow/workflow/kinds';
import { createRunner } from '@workflow/workflow/player';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { RUN_MARKS } from '@workflow/workflow/states';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Editor } from '@/components/editor/editor';
import { FLOATING_ACTION } from '@/components/editor/floating';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';

// Everything about workflows is the workflow example's own code, imported
// as it is. This file only puts the parts in the editor's places. In a
// docs column the lists hold the problems and the run log alone.
const WORDS_EN = WORDS.en;
const THEME = createTheme({ marks: RUN_MARKS }, LINEWEIGHT_THEME);
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

// Every key that deletes runs the workflow's own delete, which joins the
// flow round a step taken out, and Alt+F10 reaches the floating button.
function bindings(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return [
    ...defaults.map(b =>
      'command' in b && b.command === 'deleteElements'
        ? { ...b, command: DELETE_STEPS }
        : b
    ),
    { keys: 'Alt+F10', action: { type: 'host', name: FLOATING_ACTION } },
  ];
}

export function WorkflowBuilder() {
  const [doc] = useState<DiagramDoc>(() => sampleWorkflow('en'));
  const [shapes] = useState(() =>
    stepShapes(false, WORDS_EN.kinds, THEME.node.padding)
  );
  const [runner] = useState(createRunner);
  const [seed, setSeed] = useState(1);
  const commands = useMemo(() => workflowCommands(WORDS_EN.deleteSteps), []);
  const canConnect = useMemo<CanConnect>(
    () => workflowCanConnect(WORDS_EN.reasons),
    []
  );
  // Each step is a card. Anything else is drawn as the editor draws it.
  const renderNode = useCallback<RenderNode>(
    (node, state) =>
      kindOf(node) ? (
        <StepCard node={node} state={state} words={WORDS_EN} />
      ) : undefined,
    []
  );
  useEffect(() => () => runner.stop(), [runner]);
  return (
    <div className='workflow-builder' style={{ height: 640 }}>
      <Editor
        defaultDoc={doc}
        shapes={shapes}
        theme={THEME}
        canConnect={canConnect}
        commands={commands}
        extensions={EXTENSIONS}
        bindings={bindings}
        renderNode={renderNode}
        fileName={WORDS_EN.fileName}
        railItems={<StepItems words={WORDS_EN} />}
        nodePicker={<StepPicker words={WORDS_EN} />}
        placeOnDoubleClick={false}
        minimap={false}
        primaryAction={
          <RunButton runner={runner} seed={seed} words={WORDS_EN} />
        }
        lists={
          <>
            <ProblemList words={WORDS_EN} />
            <RunLog
              runner={runner}
              seed={seed}
              onSeed={setSeed}
              words={WORDS_EN}
            />
          </>
        }
        panels={<StepInspector words={WORDS_EN} />}
      >
        <NameNewSteps words={WORDS_EN} />
        <NextStep words={WORDS_EN} />
      </Editor>
    </div>
  );
}
