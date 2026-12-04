'use client';

import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import { KINDS } from './kinds';

// The same viewer for every kind: the Mermaid header says which it is.
// The icon set gives the architecture diagram its icons, by Mermaid's
// own names.
export function MoreKinds() {
  const [kind, setKind] = useState(KINDS[0]);
  return (
    <div>
      <fieldset className='mb-2 flex min-w-0 flex-wrap gap-2'>
        <legend className='sr-only'>Kind</legend>
        {KINDS.map(each => (
          <button
            key={each.name}
            type='button'
            aria-pressed={each === kind}
            onClick={() => setKind(each)}
          >
            {each.name}
          </button>
        ))}
      </fieldset>
      <Diagram
        source={kind?.source ?? ''}
        icons={builtinIconSet}
        title={`A ${kind?.name.toLowerCase()} diagram`}
      />
    </div>
  );
}
