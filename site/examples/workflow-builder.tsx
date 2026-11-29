'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  connectedCopy,
  type EditorExtension,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { DELETE_AND_JOIN } from '@drawsmith/workflow/edit';
import { orderCanConnect, orderCommands, orderRunner } from '@workflow/order';
import { kindIcon } from '@workflow/ui/kind-icons';
import { SeedField, StepItems, StepPicker } from '@workflow/ui/panels';
import { fieldsOf, type Kind } from '@workflow/workflow/kinds';
import { sampleWorkflow } from '@workflow/workflow/sample';
import { useEffect, useRef, useState } from 'react';
import { Editor } from '@/components/editor/editor';
import { FLOATING_ACTION } from '@/components/editor/floating';
import { NextStep } from '@/components/workflow/next-step';
import {
  ProblemList,
  RunButton,
  RunLog,
} from '@/components/workflow/run-panel';
import {
  NameNewSteps,
  StepInspector,
} from '@/components/workflow/step-inspector';
import {
  KINDS_EN,
  RULES_EN,
  renderStep,
  WORDS_EN,
  WORKFLOW_THEME,
} from './workflow-setup';

// Everything about workflows is @drawsmith/workflow and the workflow
// example's own code, imported as it is. This file only puts the parts in
// the editor's places. In a docs column the lists hold the problems and
// the run log alone.
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];
const COMMANDS = orderCommands(WORDS_EN.deleteSteps);
const CAN_CONNECT = orderCanConnect(KINDS_EN, WORDS_EN.reasons.loop);

// Every key that deletes runs the delete that joins the flow round a step
// taken out, and Alt+F10 reaches the floating button.
function bindings(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return [
    ...defaults.map(b =>
      'command' in b && b.command === 'deleteElements'
        ? { ...b, command: DELETE_AND_JOIN }
        : b
    ),
    { keys: 'Alt+F10', action: { type: 'host', name: FLOATING_ACTION } },
  ];
}

export function WorkflowBuilder() {
  const [doc] = useState<DiagramDoc>(() => sampleWorkflow('en'));
  const [seed, setSeed] = useState(1);
  const seedNow = useRef(seed);
  seedNow.current = seed;
  const [runner] = useState(() => orderRunner(KINDS_EN, () => seedNow.current));
  useEffect(() => () => runner.stop(), [runner]);
  return (
    <div className='workflow-builder' style={{ height: 640 }}>
      <Editor
        defaultDoc={doc}
        shapes={KINDS_EN.pack.shapes}
        theme={WORKFLOW_THEME}
        canConnect={CAN_CONNECT}
        commands={COMMANDS}
        extensions={EXTENSIONS}
        bindings={bindings}
        renderNode={renderStep}
        fileName={WORDS_EN.fileName}
        railItems={<StepItems kinds={KINDS_EN} words={WORDS_EN} />}
        nodePicker={<StepPicker kinds={KINDS_EN} words={WORDS_EN} />}
        placeOnDoubleClick={false}
        minimap={false}
        primaryAction={<RunButton runner={runner} words={WORDS_EN} />}
        lists={
          <>
            <ProblemList rules={RULES_EN} words={WORDS_EN} />
            <RunLog
              runner={runner}
              words={WORDS_EN}
              aside={
                <SeedField seed={seed} onSeed={setSeed} words={WORDS_EN} />
              }
            />
          </>
        }
        panels={
          <StepInspector
            kinds={KINDS_EN}
            fields={kind => fieldsOf(KINDS_EN, kind as Kind)}
            words={{
              step: WORDS_EN.stepSettings,
              name: WORDS_EN.name,
              more: WORDS_EN.moreSettings,
              field: key => WORDS_EN.fields[key] ?? key,
              choice: value => WORDS_EN.choices[value] ?? value,
            }}
          />
        }
      >
        <NameNewSteps kinds={KINDS_EN} number={WORDS_EN.number} />
        <NextStep
          kinds={KINDS_EN}
          icon={kindIcon}
          words={{
            nextStep: WORDS_EN.nextStep,
            full: WORDS_EN.reasons.outputUsed,
          }}
        />
      </Editor>
    </div>
  );
}
