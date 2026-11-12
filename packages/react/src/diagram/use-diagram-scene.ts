import type { LayoutWorkerFactory } from '@drawsmith/core/layout';
import type { IconSet } from '@drawsmith/core/svg';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type DiagramInput,
  type DiagramReport,
  type DiagramResult,
  drawDiagram,
} from './draw';
import { inputFingerprint, inputKey } from './input-key';

/** Options for `useDiagramScene`: what to draw, and how. */
export interface DiagramSceneOptions {
  /** Mermaid text, bare or inside a chat reply. Takes precedence over
   *  `doc`. */
  source?: string;
  /** A Drawsmith document, or any JSON value (or JSON text) that should be
   *  one; it is repaired by `coerceDoc`. A document that is a new object
   *  with the same content is not drawn again. */
  doc?: unknown;
  /** Where layout runs; see `DrawOptions.worker`. Read when an input is
   *  drawn, so changing it alone draws nothing again. */
  worker?: LayoutWorkerFactory | false;
  /** The icons nodes are drawn with; see `DrawOptions.icons`. Another set
   *  draws the input again; keep the same set object between renders. */
  icons?: IconSet;
  /** A drawing made ahead of time, on a server, by `prepareDiagram` from
   *  `@drawsmith/react/server`. When it was made from this same input it is
   *  shown at once, with no drawing and no loading state, so a page
   *  rendered on a server hydrates without a change; otherwise it is
   *  ignored. Later inputs are drawn as usual. */
  prepared?: PreparedDiagram;
}

/** A drawing made ahead of time, with a fingerprint of the input it was
 *  made from. Plain JSON, so it crosses from a server to the browser. */
export type PreparedDiagram = DiagramResult & {
  /** The input's fingerprint; see `inputFingerprint`. */
  key: string;
  /** For `theme="auto"`: the colours of both modes as CSS scoped to the
   *  element with this id, so a page rendered on a server follows the
   *  reader's setting from its first paint. */
  themeCss?: { id: string; css: string };
};

/** Nothing drawn yet. */
export interface DiagramLoading extends DiagramReport {
  status: 'loading';
}

/**
 * The state of a diagram being drawn: `loading` until the first input is
 * drawn, then the latest result (`ready`, `unsupported`, `empty` or
 * `error`). While a newer input is being drawn, the previous result stays
 * and `pending` is true, so an editor being typed into never flashes.
 */
export type DiagramState = (DiagramLoading | DiagramResult) & {
  /** True while a newer input than the one shown is being drawn. */
  pending: boolean;
};

const LOADING: DiagramState = {
  status: 'loading',
  pending: true,
  warnings: [],
  notes: [],
  layoutNotes: [],
};

/** A number for each icon set seen, so a new set makes a new key. */
const ICON_SETS = new WeakMap<IconSet, number>();
let iconSetCount = 0;

function iconsKey(icons: IconSet | undefined): string {
  if (!icons) return '';
  let n = ICON_SETS.get(icons);
  if (n === undefined) {
    n = ++iconSetCount;
    ICON_SETS.set(icons, n);
  }
  return `i${n}:`;
}

/** One input waiting to be drawn, with what it is drawn with. */
interface Job {
  key: string;
  input: DiagramInput;
  worker: LayoutWorkerFactory | false | undefined;
  icons: IconSet | undefined;
}

/** What the hook is drawing now and what waits for it. */
interface Queue {
  /** Aborted when the component unmounts; null while it is not mounted. */
  alive: AbortController | null;
  /** The key of the drawing in flight, if any. */
  running: string | null;
  /** The newest input that arrived while one was in flight. Older waiting
   *  inputs are dropped: only the most recent is worth drawing. */
  waiting: Job | null;
}

function jobOf(key: string, options: DiagramSceneOptions): Job {
  const { source, doc, worker, icons } = options;
  return {
    key,
    input: typeof source === 'string' ? { source } : { doc },
    worker,
    icons,
  };
}

/**
 * Draws Mermaid text or a document as a scene, off the main thread where it
 * can, and returns plain state: a status, the scene when ready, and what the
 * import, the repair and layout had to say. It never throws, whatever the
 * input.
 *
 * One input is drawn at a time. An input that arrives while another is
 * being drawn waits, replacing any input already waiting, and is drawn as
 * soon as the one in flight is shown. So while someone types into a large
 * diagram the picture keeps up, a key at a time where it can, never shows
 * an older drawing after a newer one, and always ends on the last input.
 * Restarting the layout on every key would instead show nothing until the
 * typing paused. A drawing is cancelled only when the component unmounts.
 * On the server it returns `loading` and does nothing.
 */
export function useDiagramScene(options: DiagramSceneOptions): DiagramState {
  const { source, doc, icons } = options;
  const key = useMemo(
    () => iconsKey(icons) + inputKey(source, doc),
    [source, doc, icons]
  );
  // A prepared drawing of this very input is the first state, here and on
  // the server alike, so hydration finds nothing to change.
  const [state, setState] = useState<DiagramState>(() => {
    const p = options.prepared;
    if (!p || p.key !== inputFingerprint(source, doc)) return LOADING;
    const { key: _, themeCss: __, ...result } = p;
    return { ...result, pending: false };
  });
  // The key of the input on screen, so the same input is not drawn again.
  const shown = useRef<string | null>(state.status === 'loading' ? null : key);
  // The input and options as of the latest render, read by the effects so
  // they depend on the key alone.
  const latest = useRef(options);
  latest.current = options;
  const latestKey = useRef(key);
  latestKey.current = key;
  const queue = useRef<Queue>({ alive: null, running: null, waiting: null });

  /** Draws `job`, then whatever arrived meanwhile. */
  const start = (job: Job): void => {
    const q = queue.current;
    const alive = q.alive;
    if (!alive) return;
    q.running = job.key;
    setState(prev => (prev.pending ? prev : { ...prev, pending: true }));
    drawDiagram(job.input, {
      signal: alive.signal,
      ...(job.worker !== undefined ? { worker: job.worker } : {}),
      ...(job.icons ? { icons: job.icons } : {}),
    }).then(result => {
      // Unmounted (or remounted, under StrictMode): this drawing belongs
      // to a queue that no longer exists.
      if (alive.signal.aborted || q.alive !== alive) return;
      q.running = null;
      const next = q.waiting;
      q.waiting = null;
      // Newer than what is on screen, since drawings run one at a time.
      if (result) {
        shown.current = job.key;
        setState({ ...result, pending: next !== null });
      }
      if (next) start(next);
    });
  };

  /** Asks for `job` to be drawn: now if nothing is in flight, else next. */
  const request = (job: Job): void => {
    const q = queue.current;
    if (!q.alive) return;
    if (q.running === null) {
      // Already on screen: nothing to draw, and nothing pending.
      if (job.key === shown.current) {
        q.waiting = null;
        setState(prev => (prev.pending ? { ...prev, pending: false } : prev));
        return;
      }
      start(job);
    }
    // The drawing in flight is already this input: nothing needs to wait.
    else if (q.running === job.key) q.waiting = null;
    else {
      q.waiting = job;
      setState(prev => (prev.pending ? prev : { ...prev, pending: true }));
    }
  };

  // The queue lives as long as the component is mounted. Mounting draws the
  // current input; unmounting cancels whatever is in flight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: start and request only touch refs and state setters
  useEffect(() => {
    const q = queue.current;
    const alive = new AbortController();
    q.alive = alive;
    q.running = null;
    q.waiting = null;
    request(jobOf(latestKey.current, latest.current));
    return () => {
      alive.abort();
      q.alive = null;
      q.running = null;
      q.waiting = null;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the input
  useEffect(() => {
    request(jobOf(key, latest.current));
  }, [key]);

  return state;
}
