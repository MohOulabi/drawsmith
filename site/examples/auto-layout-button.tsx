'use client';

import { useCommand } from '@drawsmith/react/edit';

// The editor's own Auto layout, as a button. It runs the layout the
// document gets, which is a layout of yours when `defaultLayout` or the
// document names one. It must be inside an `EditorRoot`.
export function AutoLayoutButton() {
  const { label, enabled, run } = useCommand('autoLayout');
  return (
    <button type='button' disabled={!enabled} onClick={() => run()}>
      {label}
    </button>
  );
}
