'use client';

import {
  type StreamState,
  useAction,
  useLabels,
  useStreaming,
  useViewport,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { useEditorLabels } from '@/components/editor/labels';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** What a screen reader is told of a writing: as it starts, and how it
 *  ended. */
function spoken(
  was: StreamState,
  now: StreamState,
  labels: ReturnType<typeof useLabels>
): string | null {
  if (now.streaming && !was.streaming) return labels.streamStarted;
  if (!now.ended || now.ended === was.ended) return null;
  return now.ended === 'complete'
    ? labels.streamComplete(now.added)
    : labels.streamStopped(now.added);
}

/**
 * The bar shown while text arrives into the editor, as a model writes it:
 * the count of what it has added so far, a Show button, which brings the
 * box round what is being written into the middle of the view, and a
 * Stop button, which runs the action `stopStreaming`. It reads `useStreaming`, so it needs no
 * prop to show: it is there whenever a writing is open. Its own status
 * region says when a writing starts and how it ended. It is
 * `data-slot="writing-bar"`.
 */
export function WritingBar({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  const words = useEditorLabels();
  const labels = useLabels();
  const state = useStreaming();
  const stop = useAction('stopStreaming');
  const view = useViewport();
  const { bounds } = state;
  const last = React.useRef(state);
  const [said, setSaid] = React.useState('');
  React.useEffect(() => {
    const line = spoken(last.current, state, labels);
    last.current = state;
    if (line) setSaid(line);
  }, [state, labels]);
  const { nodes, edges, groups } = state.added;
  return (
    <>
      {state.streaming ? (
        <div
          data-slot='writing-bar'
          className={cn(
            'flex items-center gap-2 rounded-soft border border-rule-strong bg-ground-raised py-0.5 ps-3 pe-0.5 text-meta text-ink',
            className
          )}
          {...props}
        >
          <span className='tabular-nums'>
            {words.writing(nodes + edges + groups)}
          </span>
          <Button
            data-action='show-writing'
            variant='ghost'
            size='sm'
            aria-label={words.showWritingLabel}
            disabled={!bounds}
            onClick={() => {
              if (bounds)
                view.panTo(bounds.x + bounds.w / 2, bounds.y + bounds.h / 2);
            }}
          >
            {words.showWriting}
          </Button>
          <Button
            data-action='stop-writing'
            variant='ghost'
            size='sm'
            disabled={!stop.enabled}
            onClick={() => stop.run()}
          >
            {words.stopWriting}
          </Button>
        </div>
      ) : null}
      <p role='status' className='sr-only'>
        {said}
      </p>
    </>
  );
}
