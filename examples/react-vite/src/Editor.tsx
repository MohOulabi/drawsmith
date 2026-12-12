import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useCommand,
  useHistory,
  usePlace,
} from '@drawsmith/react/edit';

// The buttons. Each hook reads the editor above it, so this component is
// rendered inside EditorRoot.
function Toolbar() {
  const place = usePlace();
  const { undo, redo, canUndo, canRedo } = useHistory();
  const remove = useCommand('deleteElements');
  return (
    <div className='toolbar' role='toolbar' aria-label='Edit the diagram'>
      <button
        type='button'
        onClick={() => place.add({ label: 'New stage' }, { field: true })}
      >
        Add
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <button
        type='button'
        onClick={() => remove.run()}
        disabled={!remove.enabled}
        title={remove.shortcut && `Delete (${remove.shortcut.label})`}
        aria-keyshortcuts={remove.shortcut?.aria}
      >
        Delete
      </button>
    </div>
  );
}

export function Editor({ doc }: { doc: DiagramDoc | undefined }) {
  return (
    <EditorRoot defaultDoc={doc}>
      <Toolbar />
      <div className='frame'>
        <Canvas className='canvas' colors='system' pressToPan />
      </div>
    </EditorRoot>
  );
}
