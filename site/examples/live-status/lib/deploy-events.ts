// Stands in for your server. It sends one event each time a step of the
// deploy changes, the way a run on your server reports itself.

export interface DeployEvent {
  step: 'build' | 'test' | 'migrate' | 'deploy';
  status: 'running' | 'passed' | 'failed';
}

const RUN: DeployEvent[] = [
  { step: 'build', status: 'running' },
  { step: 'build', status: 'passed' },
  { step: 'test', status: 'running' },
  { step: 'test', status: 'passed' },
  { step: 'migrate', status: 'running' },
  { step: 'migrate', status: 'failed' },
];

// [!mark events:6] [!note Swap this for what your server sends, such as server sent events or a WebSocket.]
export async function* deployEvents(): AsyncGenerator<DeployEvent> {
  for (const event of RUN) {
    await new Promise(resolve => setTimeout(resolve, 700));
    yield event;
  }
}
