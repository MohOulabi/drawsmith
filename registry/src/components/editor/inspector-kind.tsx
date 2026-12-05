'use client';

import type { KindSize } from '@drawsmith/core';
import {
  type KindPanelField,
  MIXED,
  useKindPanel,
  useUndoStep,
} from '@drawsmith/react/edit';
import * as React from 'react';
import {
  ChoiceField,
  FIELD_LABEL,
  InspectorSection,
  NumberField,
  TextField,
} from '@/components/editor/fields';
import { Allowed } from '@/components/editor/inspector-parts';
import { useEditorLabels } from '@/components/editor/labels';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/** A choice of at most this many values is drawn as a row of buttons, a
 *  longer one as a list that opens. */
const BUTTONS_UP_TO = 3;

/** A row that says whether a setting is the layout's or set by hand, with
 *  a button that gives it back while it is set. */
export function SetRow(props: {
  field: string;
  name: string;
  set: boolean;
  resetName: string;
  disabled: boolean;
  onReset(): void;
  children: React.ReactNode;
}): React.JSX.Element {
  const words = useEditorLabels();
  return (
    <div
      data-slot='inspector-field'
      data-field={props.field}
      data-set={props.set ? '' : undefined}
      className='grid gap-1'
    >
      <span className='flex min-h-6 items-center justify-between gap-2'>
        <span className={FIELD_LABEL}>
          {props.name}
          <span className='text-ink-soft'>
            {' · '}
            {props.set ? words.labelPlaceSet : words.labelPlaceAutomatic}
          </span>
        </span>
        {props.set ? (
          <Button
            variant='plain'
            size='sm'
            data-action={`reset-${props.field}`}
            aria-label={props.resetName}
            disabled={props.disabled}
            onClick={props.onReset}
          >
            {words.reset}
          </Button>
        ) : null}
      </span>
      {props.children}
    </div>
  );
}

/** A width and a height, side by side. */
function SizeField({ field }: { field: KindPanelField }): React.JSX.Element {
  const words = useEditorLabels();
  const step = useUndoStep();
  const { value } = field;
  const size = value === MIXED ? null : (value as KindSize);
  return (
    <div className='grid grid-cols-2 gap-2'>
      {(['w', 'h'] as const).map(key => (
        <NumberField
          key={key}
          data-field={key}
          label={key === 'w' ? words.width : words.height}
          axis={key === 'w' ? words.axisW : words.axisH}
          value={size ? size[key] : MIXED}
          {...(field.min === undefined ? {} : { min: field.min })}
          onCommit={(next, more) => {
            if (next !== null)
              step(more, options => field.set({ [key]: next }, options));
          }}
        />
      ))}
    </div>
  );
}

/** A choice drawn as a row of buttons, one pressed. */
function ChoiceButtons({
  field,
}: {
  field: KindPanelField;
}): React.JSX.Element {
  const id = React.useId();
  const value = typeof field.value === 'string' ? field.value : '';
  return (
    <div className='grid gap-1' data-field={field.field}>
      <span id={id} className={FIELD_LABEL}>
        {field.label}
      </span>
      <ToggleGroup
        type='single'
        aria-labelledby={id}
        value={value}
        onValueChange={next => {
          if (next && next !== value) field.set(next);
        }}
        className='w-full'
      >
        {field.choices.map(choice => (
          <ToggleGroupItem
            key={choice.value}
            value={choice.value}
            data-value={choice.value}
            className='h-[30px] px-1.5 text-meta'
          >
            {choice.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** One field of a kind's, drawn by its type. */
function KindControl({
  field,
  marked,
}: {
  field: KindPanelField;
  /** Whether the control carries the field's mark itself, rather than a
   *  row round it. */
  marked: boolean;
}): React.JSX.Element {
  const step = useUndoStep();
  const { value } = field;
  const mark = marked ? field.field : undefined;
  if (field.type === 'switch')
    return (
      <Toggle
        data-field={mark}
        data-mixed={value === MIXED ? '' : undefined}
        pressed={value === true}
        onPressedChange={on => field.set(on)}
        className='h-8 w-fit justify-start border-rule-strong edge-line px-2'
      >
        {field.label}
      </Toggle>
    );
  if (field.type === 'size') return <SizeField field={field} />;
  if (field.type === 'number')
    return (
      <NumberField
        data-field={mark}
        label={field.label}
        value={typeof value === 'number' || value === MIXED ? value : null}
        {...(field.min === undefined ? {} : { min: field.min })}
        {...(marked ? {} : { className: 'w-24' })}
        onCommit={(next, more) => {
          if (next !== null) step(more, options => field.set(next, options));
        }}
      />
    );
  if (field.type === 'choice')
    return field.choices.length <= BUTTONS_UP_TO ? (
      <ChoiceButtons field={field} />
    ) : (
      <ChoiceField
        field={field.field}
        label={field.label}
        value={typeof value === 'string' || value === MIXED ? value : undefined}
        options={field.choices}
        onChange={next => {
          if (next !== null) field.set(next);
        }}
      />
    );
  return (
    <TextField
      data-field={mark}
      label={field.label}
      value={value === MIXED ? MIXED : String(value)}
      onCommit={next => field.set(next)}
    />
  );
}

/** One field of a kind's: a row that says whether it is set by hand when
 *  the kind says, else the control alone. */
function KindField({ field }: { field: KindPanelField }): React.JSX.Element {
  const control =
    field.isSet === undefined ? (
      <KindControl field={field} marked />
    ) : (
      <SetRow
        field={field.field}
        name={field.label}
        set={field.isSet}
        resetName={field.resetLabel}
        disabled={field.disabled}
        onReset={field.reset}
      >
        <KindControl field={field} marked={false} />
      </SetRow>
    );
  return <Allowed on={!field.disabled}>{control}</Allowed>;
}

/**
 * The fields a kind adds for its things (`Kind.panel`), the library's own
 * sequence diagram among them, shown while the selection lies in one unit
 * of the kind and every field is about everything selected: a switch, a
 * number, a line of text, a choice (as buttons up to three values) or a
 * width and a height, each written through the kind's command as one
 * undo step. Fields with no section come first in one section with no
 * heading, then each section the kind names, under its heading.
 */
export function KindSection(): React.JSX.Element | null {
  const fields = useKindPanel();
  if (fields.length === 0) return null;
  const sections: { key: string | undefined; fields: KindPanelField[] }[] = [];
  for (const field of fields) {
    const at = sections.find(s => s.key === field.section);
    if (at) at.fields.push(field);
    else sections.push({ key: field.section, fields: [field] });
  }
  sections.sort(
    (a, b) => Number(a.key !== undefined) - Number(b.key !== undefined)
  );
  return (
    <>
      {sections.map(section => (
        <InspectorSection
          key={section.key ?? ''}
          data-section={section.key ?? 'kind'}
          {...(section.key === undefined
            ? {}
            : { title: section.fields[0]?.sectionLabel })}
        >
          {section.fields.map(field => (
            <KindField key={field.field} field={field} />
          ))}
        </InspectorSection>
      ))}
    </>
  );
}
