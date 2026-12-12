'use client';

import { Radio, RadioGroup, RadioProvider } from '@ariakit/react';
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
      {/* [!mark label:22] [!note A new key resets the field when another stage is chosen or its label changes on the canvas.] */}
      <form
        key={`${node.id}:${node.label}`}
        className='kit-field'
        onSubmit={event => {
          event.preventDefault();
          const label = new FormData(event.currentTarget).get('label');
          node.rename(String(label));
        }}
      >
        <label>
          Label
          <input
            ref={labelField}
            name='label'
            className='kit-input'
            defaultValue={node.label}
          />
        </label>
        <button type='submit' className='kit-button'>
          Rename
        </button>
      </form>
      {/* [!mark colour:21] [!note One tab stop for the group, the arrow keys choose a colour.] */}
      <RadioProvider
        value={node.colour ?? null}
        setValue={key => {
          if (typeof key === 'string') node.setColour(key);
        }}
      >
        <RadioGroup aria-label='Colour' className='kit-swatches'>
          {node.colours.map(colour => (
            <Radio
              key={colour.key}
              value={colour.key}
              aria-label={colour.name}
              title={colour.name}
              className='kit-swatch'
              render={<span />} // [!note A span with the radio's role and keys, so the swatch is drawn as you like.]
            >
              <span style={{ background: `var(--drawsmith-${colour.key})` }} />
            </Radio>
          ))}
        </RadioGroup>
      </RadioProvider>
    </div>
  );
}
