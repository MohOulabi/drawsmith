'use client';

import {
  Canvas,
  EditorRoot,
  useCommand,
  useHistory,
} from '@drawsmith/react/edit';
import doc from './checkout.drawsmith.json';

// Controls of your own, from the hooks: each knows when it can act.
function Controls() {
  const { undo, redo, canUndo, canRedo } = useHistory();
  const duplicate = useCommand('duplicate');
  const tidy = useCommand('tidy');
  return (
    <div
      className='mb-2 flex flex-wrap gap-2'
      role='toolbar'
      aria-label='Diagram'
    >
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <button
        type='button'
        onClick={() => duplicate.run()}
        disabled={!duplicate.enabled}
      >
        {duplicate.label}
      </button>
      <button type='button' onClick={() => tidy.run()} disabled={!tidy.enabled}>
        {tidy.label}
      </button>
    </div>
  );
}

export function OwnControls() {
  return (
    <EditorRoot defaultDoc={doc}>
      <Controls />
      <Canvas style={{ height: 360 }} pressToPan />
    </EditorRoot>
  );
}
