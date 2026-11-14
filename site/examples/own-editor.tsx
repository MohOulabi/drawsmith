'use client';

import {
  Canvas,
  EditorRoot,
  useAbilities,
  useHistory,
  usePlace,
  useSelection,
  useStyle,
  useTool,
  useViewport,
} from '@drawsmith/react/edit';
import { useState } from 'react';
import doc from './checkout.drawsmith.json';

// Tools by name, from the session: select, pan, text, connect and the rest.
function Tools() {
  const { tool, tools, setTool } = useTool();
  return (
    <div role='toolbar' aria-label='Tools' className='example-controls'>
      {tools.map(t => (
        <button
          key={t.name}
          type='button'
          aria-pressed={tool === t.name}
          disabled={!t.enabled}
          onClick={() => setTool(t.name)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// Adding, colouring, undoing and zooming, each from its own hook. Every
// control turns off by itself when it has nothing to do.
function Actions() {
  const place = usePlace();
  const { ids } = useSelection();
  const { setStyle } = useStyle();
  const { undo, redo, canUndo, canRedo } = useHistory();
  const { zoom, zoomIn, zoomOut, fit } = useViewport();
  const { readOnly } = useAbilities();
  return (
    <div role='toolbar' aria-label='Diagram' className='example-controls'>
      <button
        type='button'
        disabled={readOnly}
        onClick={() => place.add({ label: 'New step' }, { field: true })}
      >
        Add a step
      </button>
      <button
        type='button'
        disabled={readOnly || ids.length === 0}
        onClick={() => setStyle({ color: 'rose' })}
      >
        Colour it rose
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <button type='button' onClick={zoomOut}>
        Zoom out
      </button>
      <span className='example-readout'>{Math.round(zoom * 100)}%</span>
      <button type='button' onClick={zoomIn}>
        Zoom in
      </button>
      <button type='button' onClick={fit}>
        Fit
      </button>
    </div>
  );
}

export function OwnEditor() {
  const [readOnly, setReadOnly] = useState(false);
  return (
    <EditorRoot defaultDoc={doc} readOnly={readOnly}>
      <Tools />
      <Actions />
      <label className='example-check'>
        <input
          type='checkbox'
          checked={readOnly}
          onChange={e => setReadOnly(e.target.checked)}
        />{' '}
        Read only
      </label>
      <Canvas style={{ height: 340 }} />
    </EditorRoot>
  );
}
