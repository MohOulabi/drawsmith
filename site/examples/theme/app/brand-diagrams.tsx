'use client';

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import { brandTheme, noticeTheme } from '../lib/brand-theme';
import { ModeButtons } from './mode-buttons';

const BRANDS = [
  { name: 'Harbour', className: 'brand-harbour' },
  { name: 'Clay', className: 'brand-clay' },
];

const orders = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|Card| card[Take the payment]
  pay -->|Later| invoice[Send an invoice]
  card --> pack([Pack the order])
  invoice --> pack`;

const refunds = `flowchart LR
  ask([Refund asked]) --> check{Within 30 days?}
  check -->|No| refuse[Explain why not]
  check -->|Yes| refund([Refund the card])`;

export function BrandDiagrams() {
  const [brand, setBrand] = useState(BRANDS[0]);
  return (
    <div>
      <fieldset className='mb-2 flex min-w-0 flex-wrap gap-2'>
        <legend className='sr-only'>Brand</legend>
        {BRANDS.map(each => (
          <button
            key={each.name}
            type='button'
            aria-pressed={each === brand}
            onClick={() => setBrand(each)}
          >
            {each.name}
          </button>
        ))}
        <ModeButtons />
      </fieldset>
      {/* [!mark wrapper] [!note Every diagram inside takes the brand's colours.] */}
      <div className={brand?.className}>
        {/* [!mark diagrams:2] */}
        <Diagram source={orders} theme={brandTheme} title='An order' />
        <Diagram source={refunds} theme={noticeTheme} title='A refund' />
      </div>
    </div>
  );
}
