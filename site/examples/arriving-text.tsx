'use client';

import { Diagram } from '@drawsmith/react';
import { useEffect, useState } from 'react';

const reply = `Here is the flow you asked for:

\`\`\`mermaid
flowchart TD
  ask[Question arrives] --> search[Search the docs]
  search --> found{Found an answer?}
  found -->|Yes| write[Write the reply]
  found -->|No| human[Hand it to a person]
  write --> send[Send]
  human --> send
\`\`\``;

// A model's reply arriving a few characters at a time. The diagram is
// drawn as it grows, holding back the line still being written.
function Reply() {
  const [length, setLength] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setLength(n => {
        if (n >= reply.length) clearInterval(timer);
        return Math.min(reply.length, n + 6);
      });
    }, 40);
    return () => clearInterval(timer);
  }, []);
  return (
    <Diagram
      source={reply.slice(0, length)}
      streaming={length < reply.length} // [!code highlight]
      title='A reply as it arrives'
      style={{ height: 440, marginTop: 12 }}
    />
  );
}

export function ArrivingText() {
  const [run, setRun] = useState(0);
  return (
    <div>
      <button
        type='button'
        className='button-link'
        onClick={() => setRun(r => r + 1)}
      >
        Write it again
      </button>
      <Reply key={run} />
    </div>
  );
}
