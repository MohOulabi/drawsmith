'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useRef, useState } from 'react';

type SaveState = 'saved' | 'saving' | 'failed';

const WORDS: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  failed: 'Not saved',
};

function warnBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
}

export function DiagramEditor({
  id,
  initialDoc,
}: {
  id: string;
  initialDoc: DiagramDoc;
}) {
  // [!mark kept:3]
  const [doc, setDoc] = useState(initialDoc);
  const [lastSaved, setLastSaved] = useState(initialDoc);
  const [state, setState] = useState<SaveState>('saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(initialDoc);

  // [!mark send:18]
  async function send(next: DiagramDoc) {
    setState('saving');
    try {
      const response = await fetch(`/api/diagrams/${id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (!response.ok) throw new Error(`The server said ${response.status}.`);
      // [!note A newer change may be waiting. Only the save of the latest one ends the wait.]
      if (latest.current === next) {
        setState('saved');
        setLastSaved(next);
        window.removeEventListener('beforeunload', warnBeforeLeaving);
      }
    } catch {
      // [!note The warning stays on, so the unsaved work is not lost by closing the tab.]
      if (latest.current === next) setState('failed');
    }
  }

  // [!mark change:9]
  function changed(next: DiagramDoc, source: string) {
    latest.current = next;
    setDoc(next);
    if (source === 'layout' || source === 'load') return;
    setState('saving');
    window.addEventListener('beforeunload', warnBeforeLeaving);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(next), 500);
  }

  // [!mark revert:7]
  function revert() {
    clearTimeout(timer.current);
    latest.current = lastSaved;
    setDoc(lastSaved);
    setState('saved');
    window.removeEventListener('beforeunload', warnBeforeLeaving);
  }

  return (
    <>
      {/* [!mark bar:13] */}
      <div className='mb-2 flex items-center gap-2'>
        <span role='status'>{WORDS[state]}</span>
        {state === 'failed' ? (
          <>
            <button type='button' onClick={() => send(latest.current)}>
              Try again
            </button>
            <button type='button' onClick={revert}>
              Discard changes
            </button>
          </>
        ) : null}
      </div>
      {/* [!mark editor:9] */}
      <EditorRoot
        doc={doc} // [!note The page holds the diagram. Passing back what onChange gave changes nothing.]
        onChange={(next, { source }) => changed(next, source)}
      >
        <Canvas
          style={{ height: 420 }}
          pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
        />
      </EditorRoot>
    </>
  );
}
