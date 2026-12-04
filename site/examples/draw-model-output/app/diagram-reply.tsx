'use client';

import {
  Diagram,
  type DiagramHandle,
  type DiagramSceneState,
} from '@drawsmith/react';
import { useRef, useState } from 'react';

// [!mark props:5]
export function DiagramReply({
  settle = 'fresh',
}: {
  settle?: 'fresh' | 'keep';
}) {
  const diagram = useRef<DiagramHandle>(null);
  const [reply, setReply] = useState('');
  const [arriving, setArriving] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);

  // [!mark read:18] [!note Started by the click, so no effect is needed to read the stream.]
  async function ask() {
    setReply('');
    setSkipped([]);
    setArriving(true);
    const response = await fetch('/api/reply', {
      method: 'POST',
      body: JSON.stringify({ prompt: 'Draw our refund flow.' }),
    });
    const reader = response.body
      ?.pipeThrough(new TextDecoderStream())
      .getReader();
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        setReply(text => text + value);
      }
    }
    setArriving(false);
  }

  // [!mark settled:9]
  function onStateChange(state: DiagramSceneState) {
    if (state.status === 'ok' && !state.streaming && !state.pending) {
      setSkipped(
        state.warnings
          // [!note Notes that lose nothing, such as the prose around the diagram, are left out.]
          .filter(w => w.from !== 'mermaid' || w.severity === 'warning')
          .map(w => w.message)
      );
    }
  }

  return (
    <div>
      <button type='button' onClick={ask} disabled={arriving}>
        {arriving ? 'The reply is arriving…' : 'Ask for the refund flow'}
      </button>
      <Diagram
        ref={diagram}
        // [!mark diagram:4] [!note The whole reply goes in, prose and all. The diagram is found inside it.]
        source={reply}
        streaming={arriving}
        settle={settle}
        onStateChange={onStateChange}
        title='Refund flow'
        colors='system'
        style={{ height: 420 }}
      />
      <p className='mt-2'>
        {arriving
          ? `${reply.length} characters so far`
          : reply
            ? 'The reply is complete.'
            : 'No reply yet.'}
      </p>
      {/* [!mark tidy:5] [!note With keep, the layout as it grew stays until someone asks for a fresh one.] */}
      {settle === 'keep' && reply && !arriving && (
        <button type='button' onClick={() => diagram.current?.relayout()}>
          Tidy the layout
        </button>
      )}
      {skipped.length > 0 && (
        <ul className='mt-2'>
          {skipped.map(message => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
