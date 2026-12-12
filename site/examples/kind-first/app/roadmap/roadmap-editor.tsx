'use client';

import { Editor } from '@/components/lineweight/editor/editor';
import plan from '../../lib/launch-plan.json';
import { roadmap } from '../../lib/roadmap';

// [!mark kinds:1] [!note Made once, outside the component, so the editor gets the same list on every render.]
const KINDS = [roadmap];

export function RoadmapEditor() {
  return (
    <div style={{ height: 700 }}>
      {/* [!mark editor:10] */}
      <Editor
        defaultDoc={plan}
        kinds={KINDS}
        fileName='Launch plan'
        templates={null}
        lists={false}
        minimap={false}
        compact // [!note compact keeps the lists and the inspector shut until their buttons open them, so the drawing has the column's width.]
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </div>
  );
}
