'use client';

import type { DiagramDescription } from '@drawsmith/core';
import {
  Diagram,
  type DiagramHandle,
  type DiagramSceneState,
} from '@drawsmith/react';
import { useRef, useState } from 'react';

const signIn = `flowchart LR
  start([Sign in]) --> password[Enter the password]
  password --> ok{Right?}
  ok -->|yes| home([Home page])
  ok -->|no| reset[Reset password]
  reset --> password`;

export function SignInFlow() {
  const view = useRef<DiagramHandle>(null);
  const [said, setSaid] = useState<DiagramDescription>();
  const [picked, setPicked] = useState(
    'Press Tab to reach the diagram, then the arrow keys.'
  );

  // [!mark words:3] [!note The same words a screen reader is given, shown here so you can read them.]
  function onStateChange(state: DiagramSceneState) {
    if (state.status === 'ok') setSaid(state.description);
  }

  return (
    <div>
      <Diagram
        ref={view}
        source={signIn}
        title='Signing in' // [!mark title] [!note Said first. Without it the name is only the kind, Flowchart.]
        colors='system'
        onNodeClick={(_id, node) => setPicked(`You opened ${node.label}.`)} // [!mark click] [!note Enter and Space call it too.]
        onStateChange={onStateChange}
      />
      <p className='mt-2'>{picked}</p>
      {/* [!mark focus:3] */}
      <button type='button' onClick={() => view.current?.focusNode('reset')}>
        Go to Reset password
      </button>
      {said && (
        <details className='mt-2'>
          <summary>What a screen reader hears</summary>
          <p>{said.summary}</p>
          <ol>
            {said.lines.map(line => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
