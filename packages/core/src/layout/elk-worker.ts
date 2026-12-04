/* The layout worker: runs ELK off the main thread.

   Started by layout in a browser page, or by a host through a worker
   factory pointed at `@drawsmith/core/layout/elk-worker`. It answers one
   message per request:

     in:  { id: number, graph: ElkGraph }
     out: { id, graph: ElkGraph } or { id, error: string }

   and says `{ ready: true }` once, when it has started.

   It imports nothing from the rest of the package, so a bundler builds it
   as one small file around elkjs. */

import ELK from 'elkjs/lib/elk.bundled.js';

/** A request to the worker.
 *  @internal */
export interface ElkWorkerRequest {
  id: number;
  graph: unknown;
}

/** The worker's answer: the laid-out graph, or why there is none; or,
 *  once, that it has started.
 *  @internal */
export type ElkWorkerReply =
  | { id: number; graph: unknown }
  | { id: number; error: string }
  | { ready: true };

interface Scope {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(message: unknown): void;
}

const scope = globalThis as unknown as Scope;
const elk = new ELK();

/* Setting up elkjs's bundle inside a worker makes it claim the worker's
   messages for its own protocol. Setting the handler here, after the ELK
   instance exists, takes them back. */
scope.onmessage = event => {
  const { id, graph } = event.data as ElkWorkerRequest;
  const reply = (message: ElkWorkerReply) => scope.postMessage(message);
  elk.layout(graph as never).then(
    result => reply({ id, graph: result }),
    (error: unknown) =>
      reply({
        id,
        error: error instanceof Error ? error.message : String(error),
      })
  );
};

/* Said once, as soon as the worker has started, so layout can tell a
   worker that is working from one that never started. Loaded anywhere
   that is not a worker, it says nothing. */
if (typeof scope.postMessage === 'function')
  scope.postMessage({ ready: true } satisfies ElkWorkerReply);
