'use client';

import { Diagram, type DiagramSceneState } from '@drawsmith/react';
import { useState } from 'react';

export function Editor({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<DiagramSceneState | null>(null);
  const notes =
    state?.warnings
      .filter(w => w.from === 'layout')
      .map(w => w.code)
      .join(' ') ?? '';
  return (
    <div className='editor'>
      <label htmlFor='mermaid'>Mermaid</label>
      <textarea
        id='mermaid'
        value={text}
        spellCheck={false}
        onChange={e => setText(e.target.value)}
      />
      <Diagram
        source={text}
        className='diagram tall'
        onStateChange={setState}
      />
      <p className='status' data-layout-notes={notes}>
        {state?.status === 'ok'
          ? `${state.doc.nodes.length} nodes`
          : (state?.status ?? 'loading')}
      </p>
    </div>
  );
}
