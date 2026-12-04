'use client';

import { useState } from 'react';

/** One PNG the route gave when the site was built. */
export interface MadePng {
  address: string;
  src: string;
  width: number;
  height: number;
}

/** The route's two answers, one at a time, as a browser opening each
 *  address would show them. */
export function PngAddresses({ made }: { made: MadePng[] }) {
  const [shown, setShown] = useState(0);
  const png = made[shown];
  if (!png) return null;
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex flex-wrap items-center gap-2'>
        {made.map((each, index) => (
          <button
            key={each.address}
            type='button'
            className='rounded-md border border-neutral-400 px-3 py-1 text-sm'
            aria-pressed={index === shown}
            onClick={() => setShown(index)}
          >
            Open {each.address}
          </button>
        ))}
        <a
          className='rounded-md border border-neutral-400 px-3 py-1 text-sm'
          href={png.src}
          download='shipping.png'
        >
          Download
        </a>
      </div>
      <p role='status' className='text-sm'>
        {png.address} gave a PNG of {png.width} by {png.height} pixels, twice
        the size on screen.
      </p>
      {/* A checked pattern under the picture shows its see-through ground. */}
      <img
        src={png.src}
        alt='The shipping flow: 注文 Order, 梱包 Pack, 発送 Ship, 届いた Delivered.'
        style={{
          width: '100%',
          height: 'auto',
          backgroundColor: '#fff',
          backgroundImage:
            'conic-gradient(#ddd 25%, transparent 0 50%, #ddd 0 75%, transparent 0)',
          backgroundSize: '16px 16px',
        }}
      />
    </div>
  );
}
