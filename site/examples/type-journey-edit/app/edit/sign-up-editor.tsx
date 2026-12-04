'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useCommand,
  useDoc,
  useHistory,
} from '@drawsmith/react/edit';

// [!note Made once, outside the component, so the commands keep the same arguments on every render.]
const NEW_STEP = { node: { label: 'New step' } };
const NEW_STAGE = { node: { label: 'New stage' } };

function Toolbar() {
  // [!mark commands:2] [!note A journey is a tree: a step is a child of a stage, and a stage is a sibling of a stage.]
  const addStep = useCommand('addChild', NEW_STEP);
  const addStage = useCommand('addSibling', NEW_STAGE);
  const { undo, canUndo } = useHistory();
  const { doc } = useDoc();
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:17] */}
      <button
        type='button'
        onClick={() => addStep.run()}
        disabled={!addStep.enabled}
      >
        Add a step under it
      </button>
      <button
        type='button'
        onClick={() => addStage.run()}
        disabled={!addStage.enabled}
      >
        Add a stage beside it
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <span>{doc.nodes.length} boxes. Click a stage to select it.</span>
    </div>
  );
}

export function SignUpEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    // [!mark editor:4]
    <EditorRoot defaultDoc={initialDoc}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
