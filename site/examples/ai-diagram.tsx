'use client';

// The page that asks for a diagram and draws the reply as it arrives.
import { useCompletion } from '@ai-sdk/react';
import { Diagram } from '@drawsmith/react';
import { useState } from 'react';

export function AiDiagram() {
  const [prompt, setPrompt] = useState('How a pull request is merged');
  // `completion` is the reply so far, growing as it streams in;
  // `isLoading` is true until the last of it has come.
  const { completion, complete, isLoading, stop, error } = useCompletion({
    api: '/api/diagram',
  });

  return (
    <div>
      <form
        onSubmit={event => {
          event.preventDefault();
          void complete(prompt);
        }}
      >
        <input
          value={prompt}
          onChange={event => setPrompt(event.target.value)}
          aria-label='What to draw'
        />
        <button type='submit' disabled={isLoading}>
          Draw it
        </button>
        <button type='button' onClick={stop} disabled={!isLoading}>
          Stop
        </button>
      </form>
      {error ? <p role='alert'>{error.message}</p> : null}
      {/* The reply is prose and a fence: Diagram finds the Mermaid in it,
          holds back the line still being written while `streaming` is
          true, and lays the whole out afresh once when it turns false. */}
      <Diagram
        source={completion}
        streaming={isLoading}
        title='The diagram the model is writing'
        style={{ height: 420 }}
      />
    </div>
  );
}
