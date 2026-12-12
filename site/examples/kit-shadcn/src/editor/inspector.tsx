'use client';

import type { RefObject } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';
import { useInspected } from './editor-parts';

export function Inspector({
  labelField,
}: {
  labelField: RefObject<HTMLInputElement | null>;
}) {
  const node = useInspected();
  if (!node)
    return (
      <p className='text-sm text-muted-foreground'>
        Select one stage to change it.
      </p>
    );
  return (
    <div className='flex flex-wrap items-end gap-4'>
      {/* [!mark label:22] [!note A new key resets the field when another stage is chosen or its label changes on the canvas.] */}
      <form
        key={`${node.id}:${node.label}`}
        className='flex items-end gap-2'
        onSubmit={event => {
          event.preventDefault();
          const label = new FormData(event.currentTarget).get('label');
          node.rename(String(label));
        }}
      >
        <div className='grid gap-1.5'>
          <Label htmlFor='kit-shadcn-label'>Label</Label>
          <Input
            ref={labelField}
            id='kit-shadcn-label'
            name='label'
            defaultValue={node.label}
          />
        </div>
        <Button type='submit' variant='secondary'>
          Rename
        </Button>
      </form>
      {/* [!mark colour:25] */}
      <div className='grid gap-1.5'>
        <Label id='kit-shadcn-colour'>Colour</Label>
        <ToggleGroup
          variant='outline'
          aria-labelledby='kit-shadcn-colour'
          value={node.colour ? [node.colour] : []} // [!note Base UI keeps the pressed values in a list, here of one.]
          onValueChange={([key]) => {
            if (key) node.setColour(key); // [!note An empty list is the chosen colour pressed again. It stays chosen.]
          }}
        >
          {node.colours.map(colour => (
            <ToggleGroupItem
              key={colour.key}
              value={colour.key}
              aria-label={colour.name}
              title={colour.name}
            >
              <span
                className='size-3.5 rounded-full'
                style={{ background: `var(--drawsmith-${colour.key})` }}
              />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  );
}
