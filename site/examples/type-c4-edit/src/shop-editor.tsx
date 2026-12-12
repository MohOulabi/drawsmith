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
const BESIDE = { side: 'right' } as const;

function Toolbar() {
  // [!mark commands] [!note With no node given, it copies the kind of the selected element and joins the two with a line.]
  const addBeside = useCommand('addConnectedNode', BESIDE);
  const { undo, redo, canUndo, canRedo } = useHistory();
  const { doc } = useDoc();
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:10] */}
      <button
        type='button'
        onClick={() => addBeside.run()}
        disabled={!addBeside.enabled}
      >
        Add the same kind beside it
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <span>{doc.nodes.length} elements. Click one to select it.</span>
    </div>
  );
}

export function ShopEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    // [!mark editor:4]
    <EditorRoot defaultDoc={initialDoc}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 740 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
