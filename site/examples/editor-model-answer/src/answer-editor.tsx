'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  type StreamingEndInfo,
} from '@drawsmith/react/edit';
import { useRef, useState } from 'react';
import { AnswerBar } from './answer-bar';

export function AnswerEditor() {
  const [answer, setAnswer] = useState('');
  const [arriving, setArriving] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const request = useRef<AbortController | null>(null);

  // [!mark read:27] [!note Started by the click, so no effect is needed to read the stream.]
  async function ask() {
    const controller = new AbortController();
    request.current = controller;
    setAnswer('');
    setSkipped([]);
    setArriving(true);
    try {
      const response = await fetch('/api/reply', {
        method: 'POST',
        body: JSON.stringify({ prompt: 'Draw our refund flow.' }),
        signal: controller.signal,
      });
      const reader = response.body
        ?.pipeThrough(new TextDecoderStream())
        .getReader();
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          setAnswer(text => text + value);
        }
      }
    } catch {
      // Stopped by Stop. What was written stays on the canvas.
    }
    setArriving(false);
  }

  // [!mark ended:7]
  function onStreamingEnd(_doc: DiagramDoc, info: StreamingEndInfo) {
    setSkipped(
      info.warnings
        // [!note Notes that lose nothing, such as the prose around the diagram, are left out.]
        .filter(w => !('severity' in w) || w.severity === 'warning')
        .map(w => w.message)
    );
  }

  return (
    // [!mark editor:6]
    <EditorRoot
      source={answer} // [!note All the text so far, prose and all. The diagram is found inside it.]
      streaming={arriving}
      onStopStreaming={() => request.current?.abort()} // [!note Ends your request when someone presses Stop.]
      onStreamingEnd={onStreamingEnd}
    >
      <AnswerBar onAsk={ask} />
      <Canvas style={{ height: 420 }} colors='system' pressToPan />
      {skipped.length > 0 && (
        <ul className='mt-2'>
          {skipped.map(message => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </EditorRoot>
  );
}
