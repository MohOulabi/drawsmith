'use client';

import { useAction, useStreaming } from '@drawsmith/react/edit';

export function AnswerBar({ onAsk }: { onAsk: () => void }) {
  // [!mark state:2] [!note Re-renders only when the writing's state changes.]
  const writing = useStreaming();
  const stop = useAction('stopStreaming');
  const { nodes, edges } = writing.added;

  let said = 'No answer yet.';
  if (writing.streaming) said = `Writing: ${nodes} stages and ${edges} lines.`;
  else if (writing.ended === 'complete') said = 'The answer is complete.';
  else if (writing.ended === 'stopped')
    said = `Stopped. The ${nodes} stages written so far stay.`;

  return (
    <div className='mb-2 flex items-center gap-3'>
      {/* [!mark stop:9] */}
      {writing.streaming ? (
        <button type='button' disabled={!stop.enabled} onClick={stop.run}>
          Stop
        </button>
      ) : (
        <button type='button' onClick={onAsk}>
          Ask for the refund flow
        </button>
      )}
      <p aria-live='polite'>{said}</p>
    </div>
  );
}
