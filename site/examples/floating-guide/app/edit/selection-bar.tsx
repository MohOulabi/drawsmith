'use client';

import { useAnchor, useCommand, useSelection } from '@drawsmith/react/edit';

export function SelectionBar() {
  const { ids } = useSelection();
  const duplicate = useCommand('duplicate');
  const remove = useCommand('deleteElements');
  // [!mark anchor:6] [!note Placed outside React as the view and the drawing move, so panning and dragging render nothing.]
  const anchor = useAnchor({
    by: ids.length > 0 ? 'selection' : null, // [!note null hides the bar.]
    side: 'top',
    gap: 32, // [!note Clear of the handles and connection points the editor draws round a selected node.]
    hideWhileEditing: true,
  });
  return (
    // [!mark bar:6]
    <div
      ref={anchor.ref}
      role='toolbar'
      aria-label='The selection'
      className='flex gap-1 rounded-md border bg-white p-1 shadow-md dark:bg-neutral-900'
    >
      <button
        type='button'
        disabled={!duplicate.enabled}
        onClick={() => duplicate.run()}
      >
        {duplicate.label}
      </button>
      <button
        type='button'
        disabled={!remove.enabled}
        onClick={() => remove.run()}
      >
        {remove.label}
      </button>
    </div>
  );
}
