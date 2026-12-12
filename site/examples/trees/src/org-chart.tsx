'use client';

import {
  Canvas,
  EditorRoot,
  useCommand,
  useHistory,
  useSelection,
} from '@drawsmith/react/edit';
import team from './team.json';

// [!mark toolbar:37]
function Toolbar() {
  const { ids } = useSelection();
  // [!note Each acts on the one selected person, and switches off when it would do nothing.]
  const report = useCommand('addChild', { node: { label: 'New hire' } });
  const colleague = useCommand('addSibling', { node: { label: 'New hire' } });
  const fold = useCommand('setCollapsed');
  const tidy = useCommand('autoLayout'); // [!note Lays the whole chart out as a tree again, with the people added since.]
  const { undo, canUndo } = useHistory();

  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      <button
        type='button'
        onClick={() => report.run()}
        disabled={!report.enabled}
      >
        Add a report
      </button>
      <button
        type='button'
        onClick={() => colleague.run()}
        disabled={!colleague.enabled}
      >
        Add a colleague
      </button>
      <button type='button' onClick={() => fold.run()} disabled={!fold.enabled}>
        Fold or open
      </button>
      <button type='button' onClick={() => tidy.run()} disabled={!tidy.enabled}>
        Lay out again
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <span>{ids.length === 1 ? '' : 'Select a person.'}</span>
    </div>
  );
}

export function OrgChart() {
  return (
    // [!mark editor:9]
    <EditorRoot defaultDoc={team}>
      <Toolbar />
      <Canvas
        style={{ height: 520 }}
        stackLeavesOver={2} // [!note A parent with more than two people who have no reports of their own lists them in a column.]
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </EditorRoot>
  );
}
