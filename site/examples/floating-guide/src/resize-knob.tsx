'use client';

import {
  useAnchor,
  useCanvasControls,
  useSelection,
} from '@drawsmith/react/edit';

export function ResizeKnob() {
  const { ids } = useSelection();
  const controls = useCanvasControls();
  const one = ids.length === 1 ? ids[0] : undefined;
  const anchor = useAnchor({
    by: one ? { id: one } : null, // [!note Only for one selected stage.]
    side: 'end',
    gap: 32,
  });
  return (
    // [!mark knob:10]
    <button
      ref={anchor.ref}
      type='button'
      tabIndex={-1} // [!note The canvas's own keys still resize, so the knob takes no focus.]
      aria-hidden='true'
      title='Drag to resize'
      className='size-5 cursor-nwse-resize rounded-full border-2 border-sky-600 bg-white dark:bg-neutral-900'
      style={{ touchAction: 'none' }} // [!note A finger's drag must reach the canvas, not scroll the page.]
      onPointerDown={event => controls.begin('resize', { handle: 'se' }, event)}
    />
  );
}
