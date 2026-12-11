'use client';

import { Editor } from '@/components/lineweight/editor/editor';
import plan from '../../lib/launch-plan.json';
import { roadmap } from '../../lib/roadmap';

// [!mark kinds:1] [!note Made once, outside the component, so the editor gets the same list on every render.]
const KINDS = [roadmap];

export function RoadmapEditor() {
  return (
    <div style={{ height: 460 }}>
      {/* [!mark editor:9] */}
      <Editor
        defaultDoc={plan}
        kinds={KINDS}
        fileName='Launch plan'
        templates={null}
        lists={false}
        minimap={false}
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </div>
  );
}
