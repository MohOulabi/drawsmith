'use client';

import { coerceDoc } from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';
import { createTheme } from '@drawsmith/core/theme';
import { createMarks, Diagram } from '@drawsmith/react';
import { useEffect, useMemo, useState } from 'react';
import release from './release.drawsmith.json';

const doc = coerceDoc(release).doc;

// How each word looks, in the theme: the same words could come from a
// runner on a server, sent to the page as events.
const theme = createTheme({
  marks: {
    running: { color: 'sky', strokeWidth: 2.5 },
    done: { color: 'emerald', strokeWidth: 2 },
    flowing: { color: 'sky', strokeWidth: 2, dash: true },
  },
});

// Walks the drawing in the order readGraph gives, a step at a time,
// marking each step and the lines it takes.
export function WalkTheDrawing() {
  const marks = useMemo(() => createMarks(), []);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (run === 0) return;
    const graph = readGraph(doc);
    const steps = [...graph.order];
    marks.set({});
    const timer = setInterval(() => {
      const id = steps.shift();
      if (!id) return clearInterval(timer);
      const lines = graph.outgoing(id).map(link => link.edge);
      for (const line of graph.incoming(id))
        marks.update({ [line.edge]: 'done' });
      marks.update({ [id]: 'running' });
      setTimeout(() => {
        marks.update({ [id]: 'done' });
        for (const line of lines) marks.update({ [line]: 'flowing' });
      }, 350);
    }, 700);
    return () => clearInterval(timer);
  }, [run, marks]);
  return (
    <div>
      <button
        type='button'
        className='button-link'
        onClick={() => setRun(r => r + 1)}
      >
        Run it
      </button>
      <Diagram doc={doc} theme={theme} marks={marks} title='A release' />
    </div>
  );
}
