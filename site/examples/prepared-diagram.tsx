import { prepareDiagram } from '@drawsmith/react/server';
import { PreparedView } from './prepared-client';

const source = `flowchart LR
  request([Request]) --> load[Load data]
  load --> prepare[prepareDiagram]
  prepare --> html[HTML]
  html --> hydrate([Hydrated])`;

// On the server: draw ahead of time, then hand the result to a client
// component with the same source. The result is plain JSON, so it crosses
// to the browser as a prop.
async function Prepared() {
  const prepared = await prepareDiagram({ source });
  return <PreparedView source={source} prepared={prepared} />;
}

export function PreparedExample() {
  return <Prepared />;
}
