'use client';

import { useState } from 'react';
import { DiagramReply } from './draw-model-output/app/diagram-reply';
import { replyPace } from './page-answers-replies';

/** The model example, with its reply answered in the page. Two choices of
 *  the page's own sit above it: what happens when the reply ends, which
 *  is the `settle` the reader's page passes, and how fast the reply
 *  arrives, which only the stand-in here can change. */
export function DrawModelOutputLive() {
  const [settle, setSettle] = useState<'fresh' | 'keep'>('fresh');
  const [slow, setSlow] = useState(false);
  return (
    <div>
      <fieldset className='example-controls'>
        <legend className='sr-only'>When the reply ends</legend>
        <button
          type='button'
          aria-pressed={settle === 'fresh'}
          onClick={() => setSettle('fresh')}
        >
          Lay out afresh at the end
        </button>
        <button
          type='button'
          aria-pressed={settle === 'keep'}
          onClick={() => setSettle('keep')}
        >
          Keep what grew
        </button>
        <button
          type='button'
          aria-pressed={slow}
          onClick={() => {
            replyPace.extra = slow ? 0 : 160;
            setSlow(!slow);
          }}
        >
          Slow reply
        </button>
      </fieldset>
      <DiagramReply settle={settle} />
    </div>
  );
}
