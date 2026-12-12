'use client';

import { createTheme } from '@drawsmith/core/theme';
import { createMarks, Diagram } from '@drawsmith/react';
import { useState } from 'react';
import { deployEvents } from './lib/deploy-events';

const deploy = `flowchart LR
  build[Build] --> test[Test] --> migrate[Migrate the database] --> deploy[Deploy]`;

// [!mark looks:7] [!note A word with no look here draws nothing.]
const theme = createTheme({
  marks: {
    running: { color: 'sky', strokeWidth: 2, dash: true },
    passed: { color: 'emerald', strokeWidth: 2 },
    failed: { color: 'rose', fill: 'rose', strokeWidth: 2.5 },
  },
});

export function DeployStatus() {
  // [!mark store] [!note Made once for the life of the component. A change to it renders nothing in React.]
  const [marks] = useState(() => createMarks());
  const [running, setRunning] = useState(false);
  const [said, setSaid] = useState('No deploy yet.');

  // [!mark run:9]
  async function startDeploy() {
    marks.set({});
    setRunning(true);
    for await (const event of deployEvents()) {
      marks.update({ [event.step]: event.status });
      setSaid(`${event.step}: ${event.status}`);
    }
    setRunning(false);
  }

  return (
    <div>
      <button type='button' onClick={startDeploy} disabled={running}>
        {running ? 'Deploying…' : 'Start a deploy'}
      </button>
      {/* [!mark diagram:7] */}
      <Diagram
        source={deploy}
        theme={theme}
        marks={marks}
        title='Deploy'
        colors='system'
      />
      <p className='mt-2'>{said}</p>
    </div>
  );
}
