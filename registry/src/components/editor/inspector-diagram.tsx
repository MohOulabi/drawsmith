'use client';

// The inspector's sections with nothing selected: the diagram's
// direction, background and grid.

import type { Id } from '@drawsmith/core';
import { directionsOf } from '@drawsmith/core/document';
import {
  editorGrid,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  type GridStyle,
  setBackground,
  setDirection,
  setGrid,
  setGridSize,
} from '@drawsmith/core/edit';
import { type CommandCall, useCommands } from '@drawsmith/react/edit';
import * as React from 'react';
import {
  type ColorPickerProps,
  ColourField,
} from '@/components/editor/colour-field';
import {
  InspectorSection,
  NumberField,
  useRead,
} from '@/components/editor/fields';
import { useRun } from '@/components/editor/inspector-parts';
import {
  type DirectionName,
  useEditorLabels,
} from '@/components/editor/labels';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const GRIDS: readonly GridStyle[] = ['none', 'dots', 'lines'];

/** The flow direction of the region `id` (a group with a layout of its
 *  own), or of the diagram where it is null: only those its layout draws
 *  (`directionsOf`), with the one it is drawn in chosen. A region is laid
 *  out by its rule, so `setDirection` turns it. The diagram's own nodes
 *  keep their places, so there the choice lays the diagram out again that
 *  way (`autoLayout`, one undo step) where that is offered: a direction
 *  that only set a field would change nothing a person can see. */
export function DirectionField({ id }: { id: Id | null }): React.JSX.Element {
  const words = useEditorLabels();
  const run = useRun();
  // Each read is a value kept from one call to the next: the list is one
  // of two lists, the direction a string.
  const offered = useRead(s => directionsOf(s.doc, id, s).offered);
  const direction = useRead(s => directionsOf(s.doc, id, s).current);
  const layouts = useCommands(
    React.useMemo(
      (): CommandCall[] =>
        offered.map(d => ({ name: 'autoLayout', args: { direction: d } })),
      [offered]
    )
  );
  const directionId = React.useId();
  return (
    <div className='grid gap-1' data-field='direction'>
      <span id={directionId} className='text-meta leading-snug text-ink-soft'>
        {words.direction}
      </span>
      <ToggleGroup
        type='single'
        aria-labelledby={directionId}
        value={direction}
        onValueChange={next => {
          if (!next) return;
          const layout = layouts[offered.indexOf(next as DirectionName)];
          if (id === null && layout?.enabled) layout.run();
          else run(setDirection, { direction: next as DirectionName });
        }}
        className='w-full'
      >
        {offered.map(d => (
          <ToggleGroupItem
            key={d}
            value={d}
            data-value={d}
            className='h-[30px] px-1 text-meta'
          >
            {words.directions[d]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** With nothing selected: the diagram's direction (only those its layout
 *  draws, `directionsOf`, with the one it is drawn in chosen), background
 *  and grid, with the grid's size while it is shown. */
export function DiagramSections({
  colorPicker,
}: {
  colorPicker: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element {
  const words = useEditorLabels();
  const run = useRun();
  const background = useRead(s => s.doc.background ?? null);
  const grid = useRead(s => editorGrid(s.doc).style);
  const gridSize = useRead(s => editorGrid(s.doc).size);
  const gridId = React.useId();
  return (
    <>
      <InspectorSection data-section='diagram'>
        <DirectionField id={null} />
      </InspectorSection>
      <InspectorSection data-section='background'>
        <ColourField
          field='background'
          label={words.background}
          value={background}
          colorPicker={colorPicker}
          onChange={(color, more) => run(setBackground, { color }, more)}
        />
      </InspectorSection>
      <InspectorSection title={words.gridStyle} data-section='grid'>
        <span id={gridId} className='sr-only'>
          {words.gridStyle}
        </span>
        <ToggleGroup
          type='single'
          aria-labelledby={gridId}
          data-field='grid'
          value={grid}
          onValueChange={next => {
            if (next) run(setGrid, { grid: next as GridStyle });
          }}
          className='w-full'
        >
          {GRIDS.map(g => (
            <ToggleGroupItem
              key={g}
              value={g}
              data-value={g}
              className='h-[30px] px-1 text-meta'
            >
              {words.gridStyles[g]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {grid === 'none' ? null : (
          <NumberField
            data-field='gridSize'
            label={words.gridSize}
            value={gridSize}
            min={GRID_SIZE_MIN}
            max={GRID_SIZE_MAX}
            onCommit={(size, more) => {
              if (size !== null) run(setGridSize, { size }, more);
            }}
          />
        )}
      </InspectorSection>
    </>
  );
}
