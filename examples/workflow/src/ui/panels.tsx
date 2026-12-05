// What the page adds round the registry's editor: the five types in the
// tool rail, the picker where a line is dropped on empty canvas, the bar's
// Open, Save and Auto layout, and the seed a run is played with.

import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { useCommand, useDiagramStore, useDoc } from '@drawsmith/react/edit';
import * as React from 'react';
import { BarButton } from '@/components/editor/bar-button';
import { type NodeChoice, NodePicker } from '@/components/editor/node-picker';
import { RailItem } from '@/components/editor/tool-rail';
import { ExportIcon } from '@/components/icons/export';
import { ImportIcon } from '@/components/icons/import';
import { TidyIcon } from '@/components/icons/tidy';
import type { Words } from '../words';
import { type OrderStepTypes, STEP_TYPES } from '../workflow/step-types';
import { STEP_TYPE_ICONS } from './step-type-icons';

/** The five step types, for the rail: a click arms one, a drag brings
 *  it in, Enter adds one in the middle of the view. */
export function StepItems({
  stepTypes,
  words,
}: {
  stepTypes: OrderStepTypes;
  words: Words;
}): React.JSX.Element {
  return (
    <>
      {STEP_TYPES.map(stepType => {
        const Icon = STEP_TYPE_ICONS[stepType];
        return (
          <RailItem
            key={stepType}
            data-step-type={stepType}
            label={words.stepTypes[stepType]}
            spec={stepTypes.newStep(stepType, {
              label: words.newStep[stepType],
            })}
            icon={<Icon />}
          />
        );
      })}
    </>
  );
}

/** What a line dropped on empty canvas offers to make: every step type
 *  a line may arrive at (a trigger takes none), the type it was drawn from
 *  first. The workflow's `canConnect` still decides each one. */
export function StepPicker({
  stepTypes,
  words,
}: {
  stepTypes: OrderStepTypes;
  words: Words;
}): React.JSX.Element {
  const choices = React.useMemo<NodeChoice[]>(
    () =>
      STEP_TYPES.filter(stepType => stepType !== 'trigger').map(stepType => {
        const Icon = STEP_TYPE_ICONS[stepType];
        return {
          id: stepType,
          label: words.stepTypes[stepType],
          node: stepTypes.newStep(stepType, { label: words.newStep[stepType] }),
          icon: <Icon />,
        };
      }),
    [stepTypes, words]
  );
  return <NodePicker choices={choices} />;
}

/** The workflow as one JSON file: the document, settings in `meta`. */
export function workflowText(doc: DiagramDoc): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** Open, Save and Auto layout, in the bar. Open replaces the workflow as
 *  one undo step; Save downloads it. */
export function FileButtons({
  words,
  say,
}: {
  words: Words;
  say(text: string): void;
}): React.JSX.Element {
  const store = useDiagramStore();
  const { doc } = useDoc();
  const layout = useCommand('autoLayout', {
    direction: doc.direction ?? 'LR',
  });
  const input = React.useRef<HTMLInputElement>(null);
  const save = () => {
    const url = URL.createObjectURL(
      new Blob([workflowText(store.getState().doc)], {
        type: 'application/json',
      })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = words.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      const read = coerceDoc(JSON.parse(await file.text()));
      store.load(read.doc);
      say(words.opened);
    } catch {
      say(words.notOpened);
    }
  };
  return (
    <>
      <BarButton
        data-action='open'
        label={words.open}
        icon={<ImportIcon />}
        onClick={() => input.current?.click()}
      >
        <span className='@max-[720px]/editor:sr-only'>{words.open}</span>
      </BarButton>
      <input
        ref={input}
        type='file'
        accept='.json,application/json'
        hidden
        data-open-file
        onChange={e => {
          open(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <BarButton
        data-action='save'
        label={words.save}
        icon={<ExportIcon />}
        onClick={save}
      >
        <span className='@max-[720px]/editor:sr-only'>{words.save}</span>
      </BarButton>
      <BarButton
        data-action='auto-layout'
        label={words.autoLayout}
        icon={<TidyIcon />}
        enabled={layout.enabled}
        onClick={() => layout.run()}
      >
        <span className='@max-[720px]/editor:sr-only'>{words.autoLayout}</span>
      </BarButton>
    </>
  );
}

/** The seed a run is played with, beside the log's heading. */
export function SeedField({
  seed,
  onSeed,
  words,
}: {
  seed: number;
  onSeed(seed: number): void;
  words: Words;
}): React.JSX.Element {
  const seedId = React.useId();
  return (
    <label
      htmlFor={seedId}
      className='flex items-center gap-1.5 text-key text-ink-soft'
    >
      {words.seed}
      <input
        id={seedId}
        type='number'
        min={1}
        value={seed}
        data-seed
        onChange={e => onSeed(Math.max(1, Number(e.target.value) || 1))}
        className='h-6 w-14 rounded-soft border border-rule-strong bg-ground-raised px-1.5 text-key text-ink outline-none focus:border-hand'
      />
    </label>
  );
}
