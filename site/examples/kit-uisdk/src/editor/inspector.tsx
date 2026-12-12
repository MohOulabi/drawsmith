'use client';

import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import type { RefObject } from 'react';
import { useInspected } from './editor-parts';

export function Inspector({
  labelField,
}: {
  labelField: RefObject<HTMLInputElement | null>;
}) {
  const node = useInspected();
  if (!node) return <p className='kit-hint'>Select one stage to change it.</p>;
  return (
    <div className='kit-inspector'>
      {/* [!mark label:21] [!note A new key resets the field when another stage is chosen or its label changes on the canvas.] */}
      <form
        key={`${node.id}:${node.label}`}
        className='kit-field'
        onSubmit={event => {
          event.preventDefault();
          const label = new FormData(event.currentTarget).get('label');
          node.rename(String(label));
        }}
      >
        {/* [!note Field ties the label to the input, and gives the input its name.] */}
        <Field name='label'>
          <FieldLabel>Label</FieldLabel>
          <Input
            ref={labelField}
            className='kit-input'
            defaultValue={node.label}
          />
        </Field>
        <Button type='submit' className='kit-button'>
          Rename
        </Button>
      </form>
      {/* [!mark colour:20] [!note One tab stop for the group, the arrow keys choose a colour.] */}
      <RadioGroup
        aria-label='Colour'
        className='kit-swatches'
        value={node.colour ?? null}
        onValueChange={key => {
          if (key) node.setColour(key);
        }}
      >
        {node.colours.map(colour => (
          <Radio
            key={colour.key}
            value={colour.key}
            aria-label={colour.name}
            title={colour.name}
            className='kit-swatch'
          >
            <span style={{ background: `var(--drawsmith-${colour.key})` }} />
          </Radio>
        ))}
      </RadioGroup>
    </div>
  );
}
