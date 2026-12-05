import type { Geometry } from '@drawsmith/core';
import type { LayoutWorkerFactory } from '@drawsmith/core/layout';
import type { DrawingOptions } from '@drawsmith/core/svg';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type DiagramInput,
  type DiagramProgress,
  type DiagramReport,
  type DiagramResult,
  drawDiagram,
} from './draw';
import {
  defaultLayoutKey,
  inputFingerprint,
  inputKey,
  themeKey,
} from './input-key';

/**
 * Options for `useDiagramScene`: what to draw, and how (see
 * `DrawingOptions`). Another icon set, list of shapes or layouts, scene
 * transform, number for `stackLeaves`, theme with other content or font
 * set (by its `id`) draws the input again, so keep the same objects
 * between renders (defined outside the component, or memoised); `nodeSize`
 * is read when an input is drawn, so changing it alone draws nothing
 * again. A `prepared` drawing is shown as it was made, since functions
 * and a host's definitions cannot be sent from a server: give `prepareDiagram`
 * the same ones.
 */
export interface DiagramSceneOptions extends DrawingOptions {
  /** Mermaid text, bare or inside a chat reply, or a document written as
   *  JSON text (text that starts with `{`). Either may arrive a little at
   *  a time (see `streaming`): a document's last element waits until it
   *  is whole. Takes precedence over `doc`. */
  source?: string;
  /** A Drawsmith document, or any JSON value (or JSON text) that should be
   *  one; it is repaired by `coerceDoc`. A document that is a new object
   *  with the same content is not drawn again. A new document that shares
   *  at least half its nodes both ways with the one on screen grows from
   *  it: what was drawn keeps its place. */
  doc?: unknown;
  /** Whether `source` is still arriving, as a model's reply does token by
   *  token. While true, an unfinished last line is held back, each drawing
   *  grows from the one before, and nothing on screen moves more than it
   *  must; when it turns false the text is drawn as `settle` says. Absent:
   *  inferred, so a host that knows nothing of streams still gets this.
   *  Text that grows only at its end counts as arriving, and as complete
   *  once it has not changed for `settleAfter` ms; any other change is an
   *  edit and is drawn afresh at once. */
  streaming?: boolean;
  /** What happens when the text stops arriving. `fresh` (default): it is
   *  laid out once more from scratch, since a layout that grew line by line
   *  is rarely the best one, and a viewer moves everything to its new place
   *  in one transition. `keep`: what grew stays where it is. */
  settle?: 'fresh' | 'keep';
  /** With no `streaming` flag, how long text must stay unchanged before it
   *  counts as complete, in ms. Default 1000: a reply rarely pauses that
   *  long inside a diagram, and a reader does not notice a second. */
  settleAfter?: number;
  /** Where layout runs; see `DrawDiagramOptions.worker`. Read when an input is
   *  drawn, so changing it alone draws nothing again. */
  worker?: LayoutWorkerFactory | false;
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
  /** A fingerprint of the input it was drawn from, which `Diagram` matches
   *  against its own input so that hydrating draws nothing again. */
  key: string;
  /** For `colors="system"`: the colours of both modes as CSS scoped to the
   *  element with this id, so a page rendered on a server follows the
   *  reader's setting from its first paint. */
  colorsCss?: { id: string; css: string };
  /** For a drawing made in a theme of the host's own: that theme's
   *  variables, scoped to elements whose `data-drawsmith-theme` is
   *  `scope`, so the first paint has its colours. */
  themeCss?: { scope: string; css: string };
};

/** Nothing drawn yet. Also the state while text is arriving that is not
 *  yet a diagram (prose before the fence, a header with nothing under
 *  it). */
export interface DiagramLoading extends DiagramReport {
  status: 'loading';
  /** Which step of the first drawing is running, with the diagram's size
   *  once known, for a host that says what is happening while a large
   *  diagram takes a while. Absent before the drawing starts, and while
   *  text is arriving, where the growing diagram is its own progress. */
  progress?: DiagramProgress;
}

/**
 * The state of a diagram being drawn: `loading` until the first input is
 * drawn, then the latest result (`ok`, `unsupported`, `empty` or
 * `error`). While a newer input is being drawn, the previous result stays
 * and `pending` is true, so an editor being typed into never flashes.
 */
export type DiagramSceneState = (DiagramLoading | DiagramResult) & {
  /** True while a newer input than the one shown is being drawn. */
  pending: boolean;
  /** True while the text is still arriving (by the `streaming` flag, or
   *  inferred). The diagram has settled when this and `pending` are both
   *  false: the last drawing of the whole text is on screen. */
  streaming: boolean;
  /** Lays the current input out afresh, ignoring where things are now; a
   *  viewer moves them to their new places. For a host that keeps what
   *  grew (`settle: 'keep'`), or a document an editor changed many times.
   *  The same function on every render. */
  relayout: () => void;
};

/** The state without its function, as it is kept. */
type Kept = (DiagramLoading | DiagramResult) & {
  pending: boolean;
  streaming: boolean;
};

const LOADING: Kept = {
  status: 'loading',
  pending: true,
  streaming: false,
  warnings: [],
};

/** How long text with no `streaming` flag must stay unchanged to count as
 *  complete, in ms. */
const SETTLE_AFTER = 1000;

/** Calls `fn` at the next animation frame, or soon where there are none
 *  (a server, a test without them); returns a function that cancels it. */
function nextFrame(fn: () => void): () => void {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(fn);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(fn, 16);
  return () => clearTimeout(id);
}

/** A number for each icon set, list of definitions and scene transform seen,
 *  so a new one makes a new key. */
const SEEN = new WeakMap<object, number>();
let seenCount = 0;

function objectKey(tag: string, value: object | undefined): string {
  if (!value) return '';
  let n = SEEN.get(value);
  if (n === undefined) {
    n = ++seenCount;
    SEEN.set(value, n);
  }
  return `${tag}${n}:`;
}

/** One input waiting to be drawn, with what it is drawn with. */
interface Job {
  /** What the drawing on screen is compared with: the input, its icons
   *  and how it is laid out. */
  key: string;
  input: DiagramInput;
  worker: LayoutWorkerFactory | false | undefined;
  /** What it is drawn with. */
  drawing: DrawingOptions;
  /** The text is still arriving: hold back its last line, grow from the
   *  drawing on screen, and start at most once a frame. */
  arriving: boolean;
  /** Grow from the drawing on screen if it is mostly the same diagram. */
  keep: boolean;
  /** Drawn even if the same input is on screen or in flight. */
  force?: boolean;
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
  /** Cancels the frame a drawing of arriving text waits for, while one
   *  does. */
  frame: (() => void) | null;
}

/** Whether a source still arriving is being read: by the flag, or for a
 *  host with none, by how the text changes. */
interface Arrival {
  arriving: boolean;
  /** The source as last seen, to tell an append from an edit. */
  last: string | undefined;
  /** Cancels the timer that declares inferred text complete. */
  timer: ReturnType<typeof setTimeout> | null;
}

/** The drawing options a hook was given, and no others. */
function drawingOf(o: DiagramSceneOptions): DrawingOptions {
  const out: DrawingOptions = {};
  for (const key of DRAWING_KEYS) if (o[key] !== undefined) set(out, key, o);
  return out;
}

function set<K extends keyof DrawingOptions>(
  out: DrawingOptions,
  key: K,
  from: DrawingOptions
): void {
  out[key] = from[key];
}

/** Every drawing option, so none is left behind on its way to
 *  `drawDiagram`: a key missing here fails to compile. */
const DRAWING_KEYS = Object.keys({
  theme: true,
  fontSet: true,
  icons: true,
  shapes: true,
  layouts: true,
  kinds: true,
  defaultLayout: true,
  transformScene: true,
  nodeSize: true,
  stackLeaves: true,
} satisfies Record<keyof DrawingOptions, true>) as (keyof DrawingOptions)[];

function jobOf(
  baseKey: string,
  options: DiagramSceneOptions,
  arriving: boolean
): Job {
  const { source, doc, worker } = options;
  const isSource = typeof source === 'string';
  // A document is always worth keeping in place when it is mostly the
  // same; text only while it arrives, or when the host keeps what grew.
  const keep = !isSource || options.settle === 'keep';
  const mode = arriving ? 's' : keep ? 'k' : 'f';
  return {
    key: `${mode}${baseKey}`,
    input: isSource ? { source } : { doc },
    worker,
    drawing: drawingOf(options),
    arriving: arriving && isSource,
    keep,
  };
}

/**
 * Draws Mermaid text or a document as a scene, off the main thread where it
 * can, and returns plain state: a status, the scene when drawn, and what the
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
 *
 * Text that is still arriving (see `streaming`) is read at most once a
 * frame however fast it comes, each drawing grows from the one on screen,
 * and text that is not a diagram yet (an `empty` result that is `partial`)
 * stays `loading` rather than `empty`.
 * A type that cannot be drawn shows as `unsupported` as soon as its header
 * is complete.
 */
export function useDiagramScene(
  options: DiagramSceneOptions
): DiagramSceneState {
  const {
    source,
    doc,
    icons,
    shapes,
    layouts,
    kinds,
    theme,
    fontSet,
    transformScene,
    stackLeaves,
  } = options;
  // By what it says, so a host may write it in place on every render.
  const defaultKey = defaultLayoutKey(options.defaultLayout);
  const fontSetId = fontSet?.id;
  const baseKey = useMemo(
    () =>
      objectKey('i', icons) +
      objectKey('p', shapes) +
      objectKey('l', layouts) +
      objectKey('k', kinds) +
      objectKey('x', transformScene) +
      (theme ? `t${themeKey(theme)}:` : '') +
      (stackLeaves !== undefined ? `s${stackLeaves}:` : '') +
      (defaultKey ? `d${defaultKey}:` : '') +
      (fontSetId ? `f${fontSetId}:` : '') +
      inputKey(source, doc),
    [
      source,
      doc,
      icons,
      shapes,
      layouts,
      kinds,
      theme,
      fontSetId,
      transformScene,
      stackLeaves,
      defaultKey,
    ]
  );
  // A prepared drawing of this very input is the first state, here and on
  // the server alike, so hydration finds nothing to change.
  const [state, setState] = useState<Kept>(() => {
    const p = options.prepared;
    if (
      !p ||
      p.key !==
        inputFingerprint(
          source,
          doc,
          theme,
          stackLeaves,
          fontSet,
          options.defaultLayout
        )
    )
      return LOADING;
    const { key: _, colorsCss: __, themeCss: ___, ...result } = p;
    return { ...result, pending: false, streaming: false };
  });
  // The key of the input on screen, so the same input is not drawn again,
  // and the geometry on screen, which arriving text grows from.
  const shown = useRef<string | null>(
    state.status === 'loading'
      ? null
      : jobOf(baseKey, options, options.streaming === true).key
  );
  const geometry = useRef<Geometry | null>(
    state.status === 'ok' ? state.geometry : null
  );
  // The text of the drawing on screen, to tell text that carries on from
  // it from text that starts again.
  const text = useRef<string | undefined>(
    state.status === 'ok' ? source : undefined
  );
  // The input and options as of the latest render, read by the effects so
  // they depend on the key alone.
  const latest = useRef(options);
  latest.current = options;
  const latestKey = useRef(baseKey);
  latestKey.current = baseKey;
  const queue = useRef<Queue>({
    alive: null,
    running: null,
    waiting: null,
    frame: null,
  });
  const arrival = useRef<Arrival>({
    arriving: options.streaming === true && typeof source === 'string',
    last: source,
    timer: null,
  });

  /** Marks the state pending, and arriving or not, without a new result. */
  const mark = (pending: boolean): void => {
    const streaming = arrival.current.arriving;
    setState(prev =>
      prev.pending === pending && prev.streaming === streaming
        ? prev
        : { ...prev, pending, streaming }
    );
  };

  /** Draws `job`, then whatever arrived meanwhile. */
  const start = (job: Job): void => {
    const q = queue.current;
    const alive = q.alive;
    if (!alive) return;
    q.running = job.key;
    mark(true);
    const previous =
      (job.arriving || job.keep) && !job.force ? geometry.current : null;
    // Only a first drawing says how it is going: once something is on
    // screen, it stays there while the next one is made.
    const onProgress = job.arriving
      ? undefined
      : (progress: DiagramProgress): void => {
          if (q.alive !== alive || q.running !== job.key) return;
          setState(prev =>
            prev.status === 'loading' ? { ...prev, progress } : prev
          );
        };
    drawDiagram(job.input, {
      signal: alive.signal,
      ...(job.worker !== undefined ? { worker: job.worker } : {}),
      ...job.drawing,
      ...(job.arriving ? { streaming: true } : {}),
      ...(previous ? { previous } : {}),
      ...(onProgress ? { onProgress } : {}),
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
        const pending = next !== null;
        const streaming = arrival.current.arriving;
        if (result.status === 'empty' && result.partial) {
          // Text that is not a diagram yet (prose before the fence, a
          // header alone) is a diagram on its way, not an empty one; one
          // that is final (a closed fence with nothing in it) shows as
          // empty. A drawing already on screen stays: text seen complete a
          // moment ago, and drawn so, may have its last line held back now.
          if (
            geometry.current &&
            text.current !== undefined &&
            job.input.source?.startsWith(text.current)
          )
            mark(pending);
          else {
            geometry.current = null;
            text.current = undefined;
            setState({
              ...LOADING,
              warnings: result.warnings,
              pending,
              streaming,
            });
          }
        } else {
          const ok = result.status === 'ok';
          geometry.current = ok ? result.geometry : null;
          text.current = ok ? job.input.source : undefined;
          setState({ ...result, pending, streaming });
        }
      }
      // What waited is started at the next frame, never in the same task:
      // a drawing laid out in this thread finishes in the task it began
      // in, and starting the next at once would leave the one just made
      // unpainted, and the page unanswering, until both were done.
      if (next) later(next);
    });
  };

  /** Starts `job` now, or for arriving text at the next frame, so text
   *  is read at most once a frame however fast it comes. */
  const go = (job: Job): void => {
    if (job.key === shown.current && !job.force) {
      mark(false);
      return;
    }
    if (!job.arriving) {
      start(job);
      return;
    }
    later(job);
  };

  /** Starts `job` at the next frame, replacing anything already waiting
   *  for it. */
  const later = (job: Job): void => {
    const q = queue.current;
    q.waiting = job;
    mark(true);
    if (q.frame) return;
    q.frame = nextFrame(() => {
      q.frame = null;
      const next = q.waiting;
      q.waiting = null;
      if (!next || !q.alive) return;
      if (next.key === shown.current && !next.force) mark(false);
      else start(next);
    });
  };

  /** Asks for `job` to be drawn: now if nothing is in flight, else next. */
  const request = (job: Job): void => {
    const q = queue.current;
    if (!q.alive) return;
    if (q.running === null && q.frame === null) go(job);
    // The drawing in flight is already this input: nothing needs to wait.
    else if (q.running === job.key && !job.force) q.waiting = null;
    else {
      q.waiting = job;
      mark(true);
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
    request(jobOf(latestKey.current, latest.current, arrival.current.arriving));
    return () => {
      alive.abort();
      q.alive = null;
      q.running = null;
      q.waiting = null;
      q.frame?.();
      q.frame = null;
      const a = arrival.current;
      if (a.timer) clearTimeout(a.timer);
      a.timer = null;
    };
  }, []);

  // A new input, or a new word on whether it is still arriving.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the input
  useEffect(() => {
    const o = latest.current;
    const a = arrival.current;
    const text = o.source;
    if (a.timer) clearTimeout(a.timer);
    a.timer = null;
    if (typeof text !== 'string') a.arriving = false;
    else if (o.streaming !== undefined) a.arriving = o.streaming;
    else {
      // No flag: text that grew at its end is arriving, any other change
      // is an edit, and unchanged text (new icons) is as it was.
      if (text !== a.last)
        a.arriving = typeof a.last === 'string' && text.startsWith(a.last);
      if (a.arriving)
        a.timer = setTimeout(() => {
          a.timer = null;
          a.arriving = false;
          request(jobOf(latestKey.current, latest.current, false));
        }, o.settleAfter ?? SETTLE_AFTER);
    }
    a.last = text;
    request(jobOf(baseKey, o, a.arriving));
  }, [baseKey, options.streaming, options.settle]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reads refs only
  const relayout = useMemo(
    () => (): void => {
      const job = jobOf(
        latestKey.current,
        latest.current,
        arrival.current.arriving
      );
      request({ ...job, force: true });
    },
    []
  );

  return useMemo(() => ({ ...state, relayout }), [state, relayout]);
}
