'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useDoc,
  useHistory,
  useRunCommand,
} from '@drawsmith/react/edit';
import { useState } from 'react';

function Toolbar() {
  const { doc } = useDoc();
  // [!mark lifelines:3] [!note A participant of the text is a node drawn as a lifeline.]
  const lifelines = doc.nodes.filter(node => node.shape === 'lifeline');
  const [from, setFrom] = useState(lifelines[0]?.id ?? '');
  const [to, setTo] = useState(lifelines[1]?.id ?? '');
  const { run } = useRunCommand();
  const { undo, redo, canUndo, canRedo } = useHistory();
  const ids = new Set(lifelines.map(node => node.id));
  const messages = doc.edges.filter(
    edge => ids.has(edge.from) && ids.has(edge.to)
  );

  // [!mark add:3] [!note With no place in time given, the message goes after the last one.]
  function addMessage() {
    run('addMessage', { from, to, edge: { label: 'New message' } });
  }

  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      <select
        value={from}
        onChange={event => setFrom(event.target.value)}
        aria-label='From'
      >
        {lifelines.map(node => (
          <option key={node.id} value={node.id}>
            {node.label ?? node.id}
          </option>
        ))}
      </select>
      <select
        value={to}
        onChange={event => setTo(event.target.value)}
        aria-label='To'
      >
        {lifelines.map(node => (
          <option key={node.id} value={node.id}>
            {node.label ?? node.id}
          </option>
        ))}
      </select>
      <button type='button' onClick={addMessage}>
        Add a message
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <span>{messages.length} messages</span>
    </div>
  );
}

export function CheckoutEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    // [!mark editor:4]
    <EditorRoot defaultDoc={initialDoc}>
      <Toolbar />
      {/* [!note pressToPan leaves the wheel to the page until the canvas is pressed. A full-page editor leaves it out.] */}
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
