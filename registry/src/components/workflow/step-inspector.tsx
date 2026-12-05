// The inspector for a step: its name and its settings, each change one
// undo step, with the registry's own sections (colour, place, arrange)
// kept under a disclosure. For anything else it is the registry's
// inspector as it comes. It reads the step through `stepTypes` and its fields
// through `fields`, so it names no type of its own.

import type { DiagramNode } from '@drawsmith/core';
import { patch } from '@drawsmith/core/edit';
import { useDiagramStore, useNode, useSelection } from '@drawsmith/react/edit';
import type { Json, StepTypes } from '@drawsmith/workflow';
import * as React from 'react';
import {
  ChoiceField,
  NumberField,
  TextField,
} from '@/components/editor/fields';
import { Inspector, InspectorSections } from '@/components/editor/inspector';
import { ChevronIcon } from '@/components/icons/chevron';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';

/** A setting's field: its key in the step's settings, and what it takes.
 *  The value it starts at is the type's own setting. */
export type StepField =
  | { key: string; type: 'text' }
  | { key: string; type: 'number'; min: number; max: number }
  | { key: string; type: 'choice'; choices: readonly string[] };

/** The inspector's words. */
export interface StepInspectorWords {
  /** The step section's name. */
  step: string;
  /** The name field's label. */
  name: string;
  /** The disclosure over the registry's own sections. */
  more: string;
  /** A field's label, by its key. */
  field(key: string): string;
  /** A choice's words, by its value. */
  choice(value: string): string;
}

/** One setting's field, which writes the step's whole settings back into
 *  its `meta` as one undo step. */
function SettingField({
  stepTypes,
  node,
  field,
  words,
}: {
  stepTypes: StepTypes;
  node: DiagramNode;
  field: StepField;
  words: StepInspectorWords;
}): React.JSX.Element {
  const store = useDiagramStore();
  const settings = stepTypes.settingsOf(node);
  const value = settings[field.key];
  const set = (next: Json) =>
    store.run(patch, {
      id: node.id,
      set: { meta: { settings: { ...settings, [field.key]: next } } },
    });
  const label = words.field(field.key);
  if (field.type === 'choice')
    return (
      <ChoiceField
        field={field.key}
        label={label}
        value={String(value)}
        options={field.choices.map(c => ({ value: c, label: words.choice(c) }))}
        onChange={next => {
          if (next !== null) set(next);
        }}
      />
    );
  if (field.type === 'number')
    return (
      <NumberField
        data-field={field.key}
        label={label}
        value={Number(value)}
        min={field.min}
        max={field.max}
        onCommit={next => {
          if (next !== null) set(next);
        }}
      />
    );
  return (
    <TextField
      data-field={field.key}
      label={label}
      value={String(value ?? '')}
      onCommit={set}
    />
  );
}

/** The step's own section: its name and its type's fields. */
function StepForm({
  stepTypes,
  node,
  fields,
  words,
}: {
  stepTypes: StepTypes;
  node: DiagramNode;
  fields: (stepType: string) => readonly StepField[];
  words: StepInspectorWords;
}): React.JSX.Element | null {
  const store = useDiagramStore();
  const stepType = stepTypes.typeOf(node);
  if (stepType === undefined) return null;
  return (
    <section
      data-section='step'
      aria-label={words.step}
      className='grid gap-2.5 border-b border-rule px-3.5 pt-2.5 pb-3.5'
    >
      <TextField
        data-field='name'
        data-step={node.id}
        label={words.name}
        value={node.label ?? ''}
        onCommit={label => store.run(patch, { id: node.id, set: { label } })}
      />
      {fields(stepType).map(field => (
        <SettingField
          key={`${node.id}:${field.key}`}
          stepTypes={stepTypes}
          node={node}
          field={field}
          words={words}
        />
      ))}
    </section>
  );
}

/** The inspector in the panels column. */
export function StepInspector({
  stepTypes,
  fields,
  words,
}: {
  stepTypes: StepTypes;
  /** The fields of a type's settings, in order. */
  fields: (stepType: string) => readonly StepField[];
  words: StepInspectorWords;
}): React.JSX.Element {
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] as string) : '');
  const [open, setOpen] = React.useState(false);
  if (!node || stepTypes.typeOf(node) === undefined) return <Inspector />;
  return (
    <Inspector>
      <StepForm
        key={node.id}
        stepTypes={stepTypes}
        node={node}
        fields={fields}
        words={words}
      />
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className='flex w-full cursor-pointer items-center gap-2 border-b border-rule px-3.5 py-2.5 text-start text-meta font-[650] text-ink outline-none hover:bg-ground-sunk focus-visible:focus-ring'>
          <ChevronIcon
            size={14}
            className={open ? 'rotate-90 rtl:-rotate-90' : 'rtl:rotate-180'}
          />
          {words.more}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <InspectorSections />
        </CollapsibleContent>
      </Collapsible>
    </Inspector>
  );
}

/** The name a new step of a type starts with: the type's own (`base`),
 *  numbered from 2 when a step of that name is there already. */
export function stepName(
  base: string,
  taken: readonly (string | undefined)[],
  number: (n: number) => string = String
): string {
  const names = new Set(taken);
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${number(n)}`;
    if (!names.has(name)) return name;
  }
}

/**
 * A step made by a click on an out's point is a copy of its type with no
 * name, and its card is HTML, so there is no field to type into on the
 * canvas. This gives it its type's name (numbered where that name is taken)
 * in the same undo step, and puts the focus in the name field of its
 * panel, so the person can type its own name at once.
 */
export function NameNewSteps({
  stepTypes,
  number,
}: {
  stepTypes: StepTypes;
  /** A number as the page writes it. Absent: as digits. */
  number?: (n: number) => string;
}): null {
  const store = useDiagramStore();
  React.useEffect(
    () =>
      store.onOps(event => {
        if (event.transient || event.source !== 'user') return;
        const added = event.ops.flatMap(op =>
          op.op === 'add' && op.node?.id ? [op.node.id] : []
        );
        const made = event.doc.nodes.filter(
          n =>
            added.includes(n.id) &&
            !n.label &&
            stepTypes.typeOf(n) !== undefined
        );
        const node = made[0];
        const stepType = stepTypes.typeOf(node);
        if (made.length !== 1 || !node || stepType === undefined) return;
        const id = node.id;
        const label = stepName(
          stepTypes.labelOf(stepType),
          event.doc.nodes.map(n => n.label),
          number
        );
        // After the change that made it is told to everyone, as its own
        // batch joined to that undo step.
        queueMicrotask(() => {
          store.apply([{ op: 'update', id, set: { label } }], {
            source: 'user',
            merge: true,
            ifVersion: event.version,
          });
          focusName(id, label);
        });
      }),
    [store, stepTypes, number]
  );
  return null;
}

/** Puts the focus in the name field once the inspector shows the step,
 *  with its words selected; gives up after a second. */
function focusName(id: string, label: string): void {
  const started = performance.now();
  const look = () => {
    const field = document.querySelector<HTMLInputElement>(
      '[data-section=step] input[data-field=name]'
    );
    if (field && field.value === label && field.dataset.step === id) {
      field.focus();
      field.select();
      return;
    }
    if (performance.now() - started < 1000) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}
