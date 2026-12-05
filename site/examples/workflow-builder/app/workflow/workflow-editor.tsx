'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Editor } from '@/components/lineweight/editor/editor';
import { RailItem } from '@/components/lineweight/editor/tool-rail';
import { CodeIcon } from '@/components/lineweight/icons/code';
import { PlayIcon } from '@/components/lineweight/icons/play';
import { StopIcon } from '@/components/lineweight/icons/stop';
import { stepTypes } from '../../workflow/step-types';

// [!mark rail:17]
function StepRail() {
  return (
    <>
      <RailItem
        label='Trigger'
        spec={stepTypes.newStep('trigger')}
        icon={<PlayIcon />}
      />
      <RailItem
        label='Action'
        spec={stepTypes.newStep('action')}
        icon={<CodeIcon />}
      />
      <RailItem
        label='End'
        spec={stepTypes.newStep('end')}
        icon={<StopIcon />}
      />
    </>
  );
}

export function WorkflowEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    <div style={{ height: 600 }}>
      {/* [!mark editor:13] */}
      <Editor
        defaultDoc={initialDoc}
        shapes={stepTypes.pack.shapes}
        canConnect={stepTypes.canConnect} // [!note Asked about every line as it is drawn, so only lines the types allow are made.]
        railItems={<StepRail />}
        templates={null}
        lists={false}
        panels={false}
        minimap={false}
        placeOnDoubleClick={false} // [!note A double click would add a plain box. Steps come from the rail.]
        fileName='Order workflow'
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor leaves it out.]
      />
    </div>
  );
}
