'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Editor } from '@/components/lineweight/editor/editor';
import { RailItem } from '@/components/lineweight/editor/tool-rail';
import { CodeIcon } from '@/components/lineweight/icons/code';
import { PlayIcon } from '@/components/lineweight/icons/play';
import { StopIcon } from '@/components/lineweight/icons/stop';
import { kinds } from '../../workflow/kinds';
import { WORKFLOW_THEME } from '../../workflow/run-look';
import { RunControls } from './run-controls';

function StepRail() {
  return (
    <>
      <RailItem
        label='Trigger'
        spec={kinds.newStep('trigger')}
        icon={<PlayIcon />}
      />
      <RailItem
        label='Action'
        spec={kinds.newStep('action')}
        icon={<CodeIcon />}
      />
      <RailItem label='End' spec={kinds.newStep('end')} icon={<StopIcon />} />
    </>
  );
}

export function WorkflowEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    <div style={{ height: 600 }}>
      <Editor
        defaultDoc={initialDoc}
        shapes={kinds.pack.shapes}
        theme={WORKFLOW_THEME} // [!code highlight] [!note How each state of a run looks.]
        canConnect={kinds.canConnect}
        railItems={<StepRail />}
        templates={null}
        lists={false}
        panels={false}
        minimap={false}
        placeOnDoubleClick={false}
        fileName='Order workflow'
        pressToPan
      >
        {/* [!mark controls] [!note Inside the editor, so it reaches the drawing and its marks. It sits under the canvas.] */}
        <RunControls />
      </Editor>
    </div>
  );
}
