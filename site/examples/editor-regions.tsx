'use client';

import { usePlace } from '@drawsmith/react/edit';
import { DRAWIO_BINDINGS } from '@/components/lineweight/editor/drawio-bindings';
import { Editor } from '@/components/lineweight/editor/editor';
import doc from './checkout.drawsmith.json';

// Rail items of your own, in place of the shapes: each adds a node.
function Stamps() {
  const place = usePlace();
  return (
    <>
      {['Idea', 'Task', 'Done'].map(word => (
        <button
          key={word}
          type='button'
          className='rail-stamp'
          onClick={() => place.add({ label: word, shape: 'round' })}
        >
          {word}
        </button>
      ))}
    </>
  );
}

// Regions left out with false, the rail given items of the host's own,
// and draw.io's chords added after the default keys.
export function EditorRegions() {
  return (
    <div style={{ height: 460 }}>
      <Editor
        defaultDoc={doc}
        lists={false}
        minimap={false}
        compact
        pressToPan
        railItems={<Stamps />}
        bindings={defaults => [...defaults, ...DRAWIO_BINDINGS]}
      />
    </div>
  );
}
