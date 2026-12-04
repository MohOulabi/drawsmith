'use client';

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import { LOOKS } from './brand-looks';

const source = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|Card| card[Take the payment]
  pay -->|Later| invoice[Send an invoice]
  card --> pack[Pack the order]
  invoice --> pack
  pack --> ship([Ship it])`;

// One diagram, three themes. The page's own light or dark mode picks the
// colours within each.
export function ThemeSwitch() {
  const [look, setLook] = useState(LOOKS[0]);
  return (
    <div>
      <fieldset className='mb-2 flex min-w-0 flex-wrap gap-2'>
        <legend className='sr-only'>Theme</legend>
        {LOOKS.map(each => (
          <button
            key={each.name}
            type='button'
            aria-pressed={each === look}
            onClick={() => setLook(each)}
          >
            {each.name}
          </button>
        ))}
      </fieldset>
      <Diagram source={source} theme={look?.theme} title='An order' />
    </div>
  );
}
