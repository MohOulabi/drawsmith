// The inspector for a step: its name and its settings, each change one
// undo step, with the registry's own sections (colour, place, arrange)
// kept under a disclosure. For anything else it is the registry's
// inspector as it comes.

import type { DiagramNode } from '@drawsmith/core';
import { patch } from '@drawsmith/core/edit';
import { useDiagramStore, useNode, useSelection } from '@drawsmith/react/edit';
import * as React from 'react';
import { NumberField, TextField } from '@/components/editor/fields';
import {
  ChoiceField,
  Inspector,
  InspectorSections,
} from '@/components/editor/inspector';
import { ChevronIcon } from '@/components/icons/chevron';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import type { Words } from '../words';
import {
  type Field,
  KIND_INFO,
  kindOf,
  settingsOf,
  stepName,
} from '../workflow/kinds';

/** One setting's field, which writes the step's whole settings back into
 *  its `meta` as one undo step. */
function SettingField({
  node,
  field,
  words,
}: {
  node: DiagramNode;
  field: Field;
  words: Words;
}): React.JSX.Element {
  const store = useDiagramStore();
  const settings = settingsOf(node);
  const value = settings[field.key];
  const set = (next: string | number) =>
    store.run(patch, {
      id: node.id,
      set: { meta: { settings: { ...settings, [field.key]: next } } },
    });
  const label = words.fields[field.key] ?? field.key;
  if (field.type === 'choice')
    return (
      <ChoiceField
        field={field.key}
        label={label}
        value={String(value)}
        options={field.choices.map(c => ({
          value: c,
          label: words.choices[c] ?? c,
        }))}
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
      value={String(value)}
      onCommit={set}
    />
  );
}

/** The step's own section: its name and its kind's settings. */
function StepForm({
  node,
  words,
}: {
  node: DiagramNode;
  words: Words;
}): React.JSX.Element | null {
  const store = useDiagramStore();
  const kind = kindOf(node);
  if (!kind) return null;
  return (
    <section
      data-section='step'
      aria-label={words.stepSettings}
      className='grid gap-2.5 border-b border-rule px-3.5 pt-2.5 pb-3.5'
    >
      <TextField
        data-field='name'
        data-step={node.id}
        label={words.name}
        value={node.label ?? ''}
        onCommit={label => store.run(patch, { id: node.id, set: { label } })}
      />
      {KIND_INFO[kind].fields.map(field => (
        <SettingField
          key={`${node.id}:${field.key}`}
          node={node}
          field={field}
          words={words}
        />
      ))}
    </section>
  );
}

/** The inspector in the panels column. */
export function StepInspector({ words }: { words: Words }): React.JSX.Element {
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] as string) : '');
  const [open, setOpen] = React.useState(false);
  if (!node || !kindOf(node)) return <Inspector />;
  return (
    <Inspector>
      <StepForm key={node.id} node={node} words={words} />
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className='flex w-full cursor-pointer items-center gap-2 border-b border-rule px-3.5 py-2.5 text-start text-meta font-[650] text-ink outline-none hover:bg-ground-sunk focus-visible:focus-ring'>
          <ChevronIcon
            size={14}
            className={open ? 'rotate-90 rtl:-rotate-90' : 'rtl:rotate-180'}
          />
          {words.moreSettings}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <InspectorSections />
        </CollapsibleContent>
      </Collapsible>
    </Inspector>
  );
}

/**
 * A step made by a click on an output's point is a copy of its kind with
 * no name, and its card is HTML, so there is no field to type into on the
 * canvas. This gives it its kind's name (numbered where that name is taken)
 * in the same undo step, and puts the focus in the name field of its
 * panel, so the person can type its own name at once.
 */
export function NameNewSteps({ words }: { words: Words }): null {
  const store = useDiagramStore();
  React.useEffect(
    () =>
      store.onOps(event => {
        if (event.transient || event.source !== 'user') return;
        const added = event.ops.flatMap(op =>
          op.op === 'add' && op.node?.id ? [op.node.id] : []
        );
        const made = event.doc.nodes.filter(
          n => added.includes(n.id) && !n.label && kindOf(n)
        );
        const node = made[0];
        const kind = kindOf(node);
        if (made.length !== 1 || !node || !kind) return;
        const id = node.id;
        const label = stepName(
          words.kinds[kind],
          event.doc.nodes.map(n => n.label),
          words.number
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
    [store, words]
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
