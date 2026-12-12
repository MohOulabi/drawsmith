'use client';

import { createTheme } from '@drawsmith/core/theme';
import { createMarks, Diagram } from '@drawsmith/react';
import { useMemo } from 'react';

const source = `flowchart LR
  build[Build] --> test[Test] --> deploy[Deploy]`;

// How each word looks. A mark style uses the words of a document's own
// style: color, fill, textColor, strokeWidth and dash.
const theme = createTheme({
  marks: {
    passed: { color: 'emerald', strokeWidth: 2 },
    failed: { color: 'rose', fill: 'rose', strokeWidth: 2.5 },
  },
});

export function MarksBasic() {
  // One store for the life of the component. Changing a mark in it
  // redraws only that element: no layout, no new scene, no React render.
  const marks = useMemo(() => createMarks({ build: 'passed' }), []);
  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        <button type='button' onClick={() => marks.update({ test: 'passed' })}>
          Test passes
        </button>
        <button type='button' onClick={() => marks.update({ test: 'failed' })}>
          Test fails
        </button>
        <button type='button' onClick={() => marks.set({})}>
          Clear every mark
        </button>
      </div>
      <Diagram source={source} theme={theme} marks={marks} title='A build' />
    </div>
  );
}
