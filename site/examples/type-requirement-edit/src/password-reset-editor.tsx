'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useCommand,
  useDoc,
  useHistory,
} from '@drawsmith/react/edit';

function Toolbar() {
  // [!mark commands:2] [!note General commands. A requirement diagram has none of its own.]
  const copy = useCommand('duplicate');
  const remove = useCommand('deleteElements');
  const { undo, canUndo } = useHistory();
  const { doc } = useDoc();
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:13] */}
      <button type='button' onClick={() => copy.run()} disabled={!copy.enabled}>
        Copy the selected box
      </button>
      <button
        type='button'
        onClick={() => remove.run()}
        disabled={!remove.enabled}
      >
        Delete it
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <span>{doc.nodes.length} boxes. Click one to select it.</span>
    </div>
  );
}

export function PasswordResetEditor({
  initialDoc,
}: {
  initialDoc: DiagramDoc;
}) {
  return (
    // [!mark editor:4]
    <EditorRoot defaultDoc={initialDoc}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
