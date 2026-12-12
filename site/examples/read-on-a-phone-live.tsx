'use client';

import { Diagram } from '@drawsmith/react';
import type { ReactNode } from 'react';
import { ReleaseFlow } from './read-on-a-phone/src/release-flow';
import releaseFlow from './read-on-a-phone/src/release-flow.json';

/** A frame as wide as a phone's screen, with the words above it. */
function Phone({ name, children }: { name: string; children: ReactNode }) {
  return (
    <figure className='m-0 min-w-0' style={{ width: 320, maxWidth: '100%' }}>
      <figcaption className='mb-1 text-sm'>{name}</figcaption>
      <div className='rounded-lg border p-2'>{children}</div>
    </figure>
  );
}

/** The phone page's flow twice in phone-wide frames: as the diagram
 *  opens with no `readableFit`, fitted whole, and as the example's file
 *  opens it. */
export function ReadOnAPhoneLive() {
  return (
    <div className='flex flex-wrap gap-4'>
      <Phone name='Without readableFit'>
        <Diagram doc={releaseFlow} title='From pull request to release' />
      </Phone>
      <Phone name='With readableFit={12}'>
        <ReleaseFlow />
      </Phone>
    </div>
  );
}
