'use client';

import { Diagram, type DiagramProps } from '@drawsmith/react';
import { useState } from 'react';

const INPUTS = {
  flowchart: 'flowchart LR\n  a[Ask] --> b[Answer]',
  gantt: 'gantt\n  title A plan\n  section One\n  Write :a1, 2026-01-01, 3d',
  prose: 'There is no diagram in this text.',
  empty: '',
} as const;

// Each state the diagram can be in, drawn in words of your own. Each
// function is given that state, typed.
const states: Pick<
  DiagramProps,
  'renderLoading' | 'renderUnsupported' | 'renderEmpty' | 'renderError'
> = {
  renderLoading: (state, slow) => (
    <p>{slow ? `Still working: ${state.progress?.step}` : 'Drawing…'}</p>
  ),
  renderUnsupported: state => (
    <p>
      {state.keyword} diagrams are not drawn yet. The text was:{' '}
      <code>{state.source.split('\n')[0]}</code>
    </p>
  ),
  renderEmpty: state => (
    <p>{state.reason === 'not-mermaid' ? 'No diagram found.' : 'Empty.'}</p>
  ),
  renderError: state => <p>Could not draw this: {state.message}</p>,
};

export function DiagramStates() {
  const [input, setInput] = useState<keyof typeof INPUTS>('flowchart');
  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        {Object.keys(INPUTS).map(name => (
          <button
            key={name}
            type='button'
            onClick={() => setInput(name as keyof typeof INPUTS)}
          >
            {name}
          </button>
        ))}
      </div>
      <Diagram source={INPUTS[input]} title='A diagram' {...states} />
    </div>
  );
}
