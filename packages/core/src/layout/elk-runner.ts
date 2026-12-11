/* Where ELK runs.

   elkjs is about 470 kB gzipped, so it is never part of this module's
   bundle: it is loaded by a dynamic import the first time a layout needs it.

   - A host can pass its own ELK instance (for example elkjs's own
     `new ELK({ workerUrl })`), which is then used as it is.
   - In a browser page, ELK runs in a Web Worker, started from the worker
     file published next to this module. The `new Worker(new URL(...,
     import.meta.url))` form below is the one bundlers recognise (Vite's
     production build, webpack and Turbopack among them), so they bundle
     the worker with no configuration. Vite's dev server moves this module
     into its dependency cache, where the worker file is not, unless
     `@drawsmith/core` is left out of `optimizeDeps` (with
     `elkjs/lib/elk.bundled.js` added to it). A host whose bundler cannot
     start the worker can pass its own factory. If the worker cannot start,
     ELK runs on the main thread and layout says so.
   - Everywhere else (Node, Bun, Deno, inside a worker) ELK runs in the
     same thread. A server is not drawing frames, and a worker is already
     off the main thread.

   One worker is started per factory and kept, because loading ELK costs
   more than most layouts. ELK cannot stop a layout halfway, so cancelling
   the layout the worker is busy with ends the worker; the next layout
   starts a fresh one. */

import type { ElkGraph, ElkInstance } from './elk-types';
import { PART_LOAD_LIMIT_MS, withinLoadLimit } from './load-limit';
import { type LayoutNote, layoutNote } from './notes';

/** The part of an `AbortSignal` layout uses. */
export interface LayoutSignal {
  readonly aborted: boolean;
  addEventListener(type: 'abort', listener: () => void): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

/** The part of a Web Worker layout uses. A browser `Worker` is one. */
export interface LayoutWorker {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(
    type: 'message' | 'error',
    listener: (event: { data?: unknown }) => void
  ): void;
}

/** Starts a worker that runs `@drawsmith/core/layout/elk-worker`. */
export type LayoutWorkerFactory = () => LayoutWorker;

/** How ELK is run for one layout. */
export interface ElkRunOptions {
  /** An ELK instance to use as it is. */
  elk?: ElkInstance;
  /** A worker factory, or `false` to run in the same thread. */
  worker?: LayoutWorkerFactory | false;
  signal?: LayoutSignal;
}

/** Why a run did not give a graph. */
export type ElkRunFailure =
  | { reason: 'aborted' }
  | { reason: 'failed'; message: string };

/** What a run gives: ELK's answer, or why there is none. */
export type ElkRunResult = { graph: ElkGraph } | ElkRunFailure;

declare const Worker: new (
  url: unknown,
  options: { type: 'module' }
) => LayoutWorker;
declare const URL: new (url: string, base: string) => unknown;

/** Whether this is a browser page's main thread, where ELK must not run. */
function onBrowserPage(): boolean {
  return (
    typeof (globalThis as { document?: unknown }).document !== 'undefined' &&
    typeof Worker === 'function'
  );
}

/** What Vite's dev server needs to start the worker, said where the
 *  worker could not start because that server moved this module into its
 *  cache of packages. */
export const VITE_WORKER_ADVICE =
  "Vite's dev server moved @drawsmith/core into its cache, where the layout worker's file is not, so the layout ran on the page's main thread. In vite.config.ts add optimizeDeps: { exclude: ['@drawsmith/core'], include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'] }; the docs page \"Show a diagram in a Vite app\" says why. A production build needs nothing.";

/** Whether a module at `url` was moved into Vite's dev server's cache of
 *  packages, which no production build has: `.vite/deps` by default, or a
 *  `deps` folder of the host's own `cacheDir`, whose files Vite serves with
 *  its `?v=` print. */
export function inViteDevCache(url: string | undefined): boolean {
  return (
    typeof url === 'string' &&
    (url.includes('/.vite/deps/') || /\/deps\/[^/?]+\.js\?v=\w+/.test(url))
  );
}

/* Kept on the page's global object, so two copies of this module in one
   page (one per bundle that holds it) still say it once. */
const TOLD_VITE = Symbol.for('drawsmith.toldViteWorker');

/** Says once on the console, and in the note, what a Vite dev server
 *  needs when the worker failed there. Elsewhere the note says what it
 *  always said, and the console is left alone: in a production build the
 *  main thread may be the host's own choice. */
export function mainThreadNote(url: string | undefined): LayoutNote {
  if (!inViteDevCache(url))
    return layoutNote(
      'main-thread',
      'The layout worker could not start here, so the layout ran on the main thread. Pass a worker factory to keep it off the main thread.'
    );
  const page = globalThis as { [TOLD_VITE]?: true };
  if (!page[TOLD_VITE]) {
    page[TOLD_VITE] = true;
    (
      globalThis as { console?: { warn?: (text: string) => void } }
    ).console?.warn?.(`drawsmith: ${VITE_WORKER_ADVICE}`);
  }
  return layoutNote('main-thread', VITE_WORKER_ADVICE);
}

/* Written out in full so bundlers see it and bundle the worker file. */
function startDefaultWorker(): LayoutWorker {
  return new Worker(
    new URL('./elk-worker.js', (import.meta as unknown as { url: string }).url),
    { type: 'module' }
  );
}

/* What `inTurn` reads of elkjs's in-thread runner (pinned at 0.12.1): the
   ELK instance's promise wrapper holds the stand-in worker, whose
   dispatcher serves the worker protocol and answers through the
   `postMessage` it was made with. */
interface ElkDispatcher {
  saveDispatch(event: { data: unknown }): void;
}
interface ElkInsides {
  worker?: { worker?: { dispatcher?: ElkDispatcher } };
}
type ElkAnswer = { data?: unknown; error?: unknown };

/* The algorithms elkjs registers by default; only `layered` is used. */
const ELK_ALGORITHMS = ['layered'];

/**
 * ELK in this thread, answering in the same turn of the event loop.
 *
 * ELK's work is synchronous, but elkjs's in-thread runner hands every
 * message and every answer through `setTimeout`, so a layout took two
 * turns of the event loop. A host that renders on a server and gives a
 * page one turn to finish (Next's prerender with `cacheComponents` on
 * renders in one task and stops at the next) then took a drawing that was
 * all but done for one still waiting, and refused to build. Here the
 * runner's own dispatcher is driven directly, with an answer taken as it
 * is given, so a layout ends within the turn it started in. Returns
 * undefined when the runner is not shaped as expected, and ELK is then
 * used through its own promises as before.
 */
function inTurn(elk: ElkInstance): ElkInstance | undefined {
  const found = (elk as ElkInsides).worker?.worker?.dispatcher;
  if (!found || typeof found.saveDispatch !== 'function') return undefined;
  const Dispatcher = found.constructor as new (port: {
    postMessage(message: ElkAnswer): void;
  }) => ElkDispatcher;
  let answer: ElkAnswer | undefined;
  const dispatcher = new Dispatcher({
    postMessage(message) {
      answer = message;
    },
  });
  const send = (data: Record<string, unknown>): ElkAnswer => {
    answer = undefined;
    dispatcher.saveDispatch({ data: { id: 0, ...data } });
    return answer ?? { error: new Error('ELK gave no answer') };
  };
  /* Registering is global to the runner, and doing it again changes
     nothing; it is done here so the first layout need not wait for the
     instance's own registration, which comes on a timer. */
  const registered = send({ cmd: 'register', algorithms: ELK_ALGORITHMS });
  if (registered.error !== undefined) return undefined;
  return {
    layout(graph) {
      const reply = send({
        cmd: 'layout',
        graph,
        layoutOptions: {},
        options: {},
      });
      if (reply.error !== undefined) {
        const e = reply.error;
        return Promise.reject(
          e instanceof Error
            ? e
            : new Error(
                typeof (e as { message?: unknown })?.message === 'string'
                  ? (e as { message: string }).message
                  : String(e)
              )
        );
      }
      return Promise.resolve(reply.data as ElkGraph);
    },
  };
}

let local: Promise<ElkInstance> | undefined;

/** ELK in this thread, loaded on first use. */
function localElk(): Promise<ElkInstance> {
  if (!local) {
    local = (async () => {
      /* elkjs's bundle, set up where `self` exists but `document` does not
         (Bun, or inside a worker), sets `self.onmessage` to serve its own
         worker protocol. That would take a host worker's messages, and
         keeps Bun from exiting. Put back whatever was there. */
      const scope = globalThis as { onmessage?: unknown };
      const had = 'onmessage' in scope;
      const before = scope.onmessage;
      const mod = await withinLoadLimit(
        import('elkjs/lib/elk.bundled.js'),
        'ELK'
      );
      const ELK = ((mod as { default?: unknown }).default ??
        mod) as new () => ElkInstance;
      // The constructor is what loads the part that sets the handler.
      const elk = new ELK();
      if (scope.onmessage !== before) {
        if (had) scope.onmessage = before;
        else delete scope.onmessage;
      }
      return inTurn(elk) ?? elk;
    })();
    local.catch(() => {
      local = undefined;
    });
  }
  return local;
}

interface Job {
  graph: ElkGraph;
  done(result: ElkRunResult | 'worker-failed'): void;
}

interface Pool {
  run(
    graph: ElkGraph,
    signal?: LayoutSignal
  ): Promise<ElkRunResult | 'worker-failed'>;
}

declare function setTimeout(fn: () => void, ms: number): unknown;
declare function clearTimeout(id: unknown): void;

/* A kept worker and the layouts waiting on it, answered in order. A
   worker says it is ready as soon as it has started; one that says
   nothing within the load limit, as when its file is refused or never
   arrives, counts as one that could not start. */
function createPool(factory: LayoutWorkerFactory): Pool {
  let worker: LayoutWorker | undefined;
  /* Set once a worker fails before it ever answered: the factory does not
     work here, so later layouts go straight to the main thread. */
  let broken = false;
  let answered = false;
  let next = 0;
  const jobs = new Map<number, Job>();

  const spawn = (): LayoutWorker => {
    const w = factory();
    worker = w;
    let silent: unknown;
    const fail = () => {
      if (worker !== w) return;
      if (!answered) broken = true;
      worker = undefined;
      w.terminate();
      const waiting = [...jobs.values()];
      jobs.clear();
      for (const job of waiting) job.done('worker-failed');
    };
    if (!answered) {
      silent = setTimeout(fail, PART_LOAD_LIMIT_MS);
      (silent as { unref?(): void } | undefined)?.unref?.();
    }
    w.addEventListener('message', event => {
      if (worker !== w) return;
      answered = true;
      clearTimeout(silent);
      const data = event.data as {
        id: number;
        ready?: true;
        graph?: ElkGraph;
        error?: string;
      };
      if (data.ready) return;
      const job = jobs.get(data.id);
      if (!job) return;
      jobs.delete(data.id);
      job.done(
        data.graph
          ? { graph: data.graph }
          : {
              reason: 'failed',
              message: data.error ?? 'the layout worker failed',
            }
      );
    });
    w.addEventListener('error', () => {
      clearTimeout(silent);
      fail();
    });
    return w;
  };

  const restart = () => {
    worker?.terminate();
    worker = undefined;
    if (jobs.size === 0) return;
    const w = spawn();
    for (const [id, job] of jobs) w.postMessage({ id, graph: job.graph });
  };

  return {
    run(graph, signal) {
      return new Promise(resolve => {
        if (broken) {
          resolve('worker-failed');
          return;
        }
        let w = worker;
        if (!w) {
          try {
            w = spawn();
          } catch {
            broken = true;
            resolve('worker-failed');
            return;
          }
        }
        const id = next++;
        const onAbort = () => {
          if (!jobs.has(id)) return;
          const busy = jobs.keys().next().value === id;
          jobs.delete(id);
          resolve({ reason: 'aborted' });
          if (busy) restart();
        };
        jobs.set(id, {
          graph,
          done(result) {
            signal?.removeEventListener('abort', onAbort);
            resolve(result);
          },
        });
        signal?.addEventListener('abort', onAbort);
        w.postMessage({ id, graph });
      });
    },
  };
}

const pools = new WeakMap<LayoutWorkerFactory, Pool>();

function poolFor(factory: LayoutWorkerFactory): Pool {
  let pool = pools.get(factory);
  if (!pool) {
    pool = createPool(factory);
    pools.set(factory, pool);
  }
  return pool;
}

/* Runs `work`, giving up as soon as the signal fires. The work itself
   cannot be stopped; its answer is dropped. */
function untilAborted(
  work: () => Promise<ElkGraph>,
  signal: LayoutSignal | undefined
): Promise<ElkRunResult> {
  return new Promise(resolve => {
    const onAbort = () => resolve({ reason: 'aborted' });
    signal?.addEventListener('abort', onAbort);
    work().then(
      graph => {
        signal?.removeEventListener('abort', onAbort);
        resolve(signal?.aborted ? { reason: 'aborted' } : { graph });
      },
      (error: unknown) => {
        signal?.removeEventListener('abort', onAbort);
        resolve({
          reason: 'failed',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    );
  });
}

/** Lays out an ELK graph. Never throws. Notes go into `notes`. */
export async function runElk(
  graph: ElkGraph,
  o: ElkRunOptions,
  notes: LayoutNote[]
): Promise<ElkRunResult> {
  if (o.signal?.aborted) return { reason: 'aborted' };
  const host = o.elk;
  if (host) return untilAborted(() => host.layout(graph), o.signal);
  const factory =
    o.worker === false
      ? undefined
      : (o.worker ?? (onBrowserPage() ? startDefaultWorker : undefined));
  if (factory) {
    const result = await poolFor(factory).run(graph, o.signal);
    if (result !== 'worker-failed') return result;
    notes.push(
      mainThreadNote(
        factory === startDefaultWorker
          ? (import.meta as unknown as { url?: string }).url
          : undefined
      )
    );
  }
  return untilAborted(async () => (await localElk()).layout(graph), o.signal);
}
