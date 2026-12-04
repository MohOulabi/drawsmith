'use client';

import { useEffect, useRef, useState } from 'react';
import { startEditor } from './no-react/src/editor';
import orderFlow from './no-react/src/order-flow.json';

/* This site is written in React, so it needs a component to hold the
   page's element. Everything that edits is `no-react/src/editor.ts`,
   which has none, wired here as `no-react/src/main.ts` wires it. */
export function NoReactLive() {
  const svg = useRef<SVGSVGElement>(null);
  const [editor, setEditor] = useState<ReturnType<typeof startEditor>>();
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  useEffect(() => {
    if (!svg.current) return;
    const started = startEditor(svg.current, orderFlow);
    setEditor(started);
    const off = started.store.subscribe(() => {
      const { canUndo, canRedo } = started.store.getState();
      setHistory({ canUndo, canRedo });
    });
    return () => {
      off();
      started.stop();
    };
  }, []);
  return (
    <>
      <div className='mb-2 flex gap-2'>
        <button
          type='button'
          disabled={!history.canUndo}
          onClick={() => editor?.store.undo()}
        >
          Undo
        </button>
        <button
          type='button'
          disabled={!history.canRedo}
          onClick={() => editor?.store.redo()}
        >
          Redo
        </button>
      </div>
      <svg
        ref={svg}
        role='application'
        aria-label='The order flow, as an editor'
        style={{ display: 'block', width: '100%', height: 420 }}
      />
    </>
  );
}
