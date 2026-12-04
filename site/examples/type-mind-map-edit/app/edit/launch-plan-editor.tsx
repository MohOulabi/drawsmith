'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useCommand,
  useDoc,
  useHistory,
} from '@drawsmith/react/edit';

// [!note Made once, outside the component, so the command keeps the same arguments on every render.]
const NEW_TOPIC = { node: { label: 'New topic' } };

function Toolbar() {
  // [!mark commands:2]
  const addTopic = useCommand('addChild', NEW_TOPIC);
  const fold = useCommand('setCollapsed');
  const { undo, canUndo } = useHistory();
  const { doc } = useDoc();
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:13] */}
      <button
        type='button'
        onClick={() => addTopic.run()}
        disabled={!addTopic.enabled}
      >
        Add a subtopic
      </button>
      <button type='button' onClick={() => fold.run()} disabled={!fold.enabled}>
        Fold or unfold
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      {/* [!mark status] [!note A line that changes with every edit, so people see what each press did.] */}
      <span>{doc.nodes.length} topics. Click one to select it.</span>
    </div>
  );
}

export function LaunchPlanEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    // [!mark editor:4]
    <EditorRoot defaultDoc={initialDoc}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
