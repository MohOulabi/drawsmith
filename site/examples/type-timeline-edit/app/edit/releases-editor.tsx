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
const NEW_EVENT = { node: { label: 'New event' } };
const NEW_PERIOD = { node: { label: 'New period' } };

function Toolbar() {
  // [!mark commands:2] [!note A timeline is a tree: an event is a child, and a period is a sibling of a period.]
  const addEvent = useCommand('addChild', NEW_EVENT);
  const addPeriod = useCommand('addSibling', NEW_PERIOD);
  const { undo, canUndo } = useHistory();
  const { doc } = useDoc();
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:17] */}
      <button
        type='button'
        onClick={() => addEvent.run()}
        disabled={!addEvent.enabled}
      >
        Add an event under it
      </button>
      <button
        type='button'
        onClick={() => addPeriod.run()}
        disabled={!addPeriod.enabled}
      >
        Add a period beside it
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <span>
        {doc.nodes.length} boxes. Click a period or an event to select it.
      </span>
    </div>
  );
}

export function ReleasesEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    // [!mark editor:4]
    <EditorRoot defaultDoc={initialDoc}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
