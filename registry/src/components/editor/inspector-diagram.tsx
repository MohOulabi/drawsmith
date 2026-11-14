'use client';

// The inspector's sections with nothing selected: the diagram's
// direction, background and grid.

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

const DIRECTIONS: readonly DirectionName[] = ['TB', 'BT', 'LR', 'RL'];

const GRIDS: readonly GridStyle[] = ['none', 'dots', 'lines'];

/** With nothing selected: the diagram's direction, background and grid,
 *  with the grid's size while it is shown. */
export function DiagramSections({
  colorPicker,
}: {
  colorPicker: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element {
  const words = useEditorLabels();
  const run = useRun();
  const direction = useRead(s => s.doc.direction ?? 'TB');
  const background = useRead(s => s.doc.background ?? null);
  const grid = useRead(s => editorGrid(s.doc).style);
  const gridSize = useRead(s => editorGrid(s.doc).size);
  const directionId = React.useId();
  const gridId = React.useId();
  return (
    <>
      <InspectorSection data-section='diagram'>
        <div className='grid gap-1' data-field='direction'>
          <span
            id={directionId}
            className='text-meta leading-snug text-ink-soft'
          >
            {words.direction}
          </span>
          <ToggleGroup
            type='single'
            aria-labelledby={directionId}
            value={direction}
            onValueChange={next => {
              if (next) run(setDirection, { direction: next as DirectionName });
            }}
            className='w-full'
          >
            {DIRECTIONS.map(d => (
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
