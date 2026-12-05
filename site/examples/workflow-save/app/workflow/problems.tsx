'use client';

import { useDiagramStore, useDoc } from '@drawsmith/react/edit';
import { runStepRules } from '@drawsmith/workflow';
import { useMemo } from 'react';
import { RULES } from '../../workflow/step-types';

export function Problems() {
  const { doc } = useDoc();
  const store = useDiagramStore();
  // [!mark find] [!note Runs the rules again whenever the drawing changes.]
  const found = useMemo(() => runStepRules(doc, RULES), [doc]);
  if (found.length === 0)
    return (
      <p className='px-3.5 py-2 text-meta text-ink-soft'>No problems found.</p>
    );
  return (
    <ul className='min-h-0 flex-1 overflow-y-auto px-2 py-1'>
      {/* [!mark list:12] */}
      {found.map(problem => (
        <li key={`${problem.code}:${problem.step ?? ''}:${problem.port ?? ''}`}>
          <button
            type='button'
            disabled={!problem.step}
            onClick={() => problem.step && store.select([problem.step])} // [!note Each problem names its step, so a click selects it.]
            className='w-full px-1.5 py-0.5 text-start text-meta text-ink enabled:hover:underline'
          >
            {problem.message}
          </button>
        </li>
      ))}
    </ul>
  );
}
