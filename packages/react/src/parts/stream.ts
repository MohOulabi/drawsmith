/* Text that arrives while a person edits, as `EditorRoot` takes it: the
   props `source` and `streaming`, read on each committed render, turned
   into writings of `createStream`, which is loaded the first time
   `streaming` is true, so an editor that never streams never loads it.

   One writing is one unbroken span of `streaming`. Absent text is nothing
   new and never ends one. `streaming` turning false ends it as complete,
   from the value in that render or the last text read. `source={null}`,
   the action `stopStreaming`, a load, a trip beneath the writing in the
   history, an unsupported type or an error end it as stopped; after such
   a stop `source` is ignored until `streaming` has been false once. */

import type { DiagramDoc, Kind } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { EditorSession } from '@drawsmith/dom/edit';
import type {
  Stream,
  StreamEnded,
  StreamExtend,
  StreamState,
  StreamStatus,
  StreamWarning,
} from '@drawsmith/dom/stream';
import type { EditorSlot } from '../hooks/editor-slot';

/** What `onStreamingEnd` is told of the writing that ended. */
export interface StreamingEndInfo {
  /** `complete` when the host said the text is all there, `stopped`
   *  otherwise. */
  readonly ended: StreamEnded;
  /** The result of the last read. */
  readonly status: StreamStatus;
  /** What the writing added that is still on the canvas. */
  readonly added: StreamState['added'];
  /** What the reader could not express, and what the writing left out. */
  readonly warnings: readonly StreamWarning[];
}

/** What a root's writings are given on each committed render. */
export interface StreamingProps {
  readonly source: unknown;
  readonly streaming: boolean;
  readonly read: Kind['read'] | undefined;
  /** What a complete end does with what was written; read when a writing
   *  opens. */
  readonly settle?: 'fresh' | 'keep' | undefined;
  /** Whether the answer adds to the canvas, and the names of the text the
   *  host sent; read when a writing opens. */
  readonly extend?: boolean | StreamExtend | undefined;
}

/** What the root's writing reports and how it is stopped. @internal */
export interface RootStreaming {
  getState(): StreamState;
  subscribe(listener: () => void): () => void;
  /** Stops the open writing, as the action `stopStreaming` does: the
   *  host's `onStopStreaming` first, then the writing ends as stopped.
   *  False when none is open. */
  stop(): boolean;
  /** The props of one committed render. */
  update(props: StreamingProps): void;
  /** The root leaves the page: its writing ends as stopped, with nothing
   *  called. */
  detach(): void;
}

/** What the root's writings call back, read when they are called. */
export interface StreamingHandlers {
  onStreamingEnd?:
    | ((doc: DiagramDoc, info: StreamingEndInfo) => void)
    | undefined;
  onStopStreaming?: (() => void) | undefined;
}

type StreamModule = typeof import('@drawsmith/dom/stream');

const NONE = { nodes: 0, edges: 0, groups: 0 };

/** Before any writing. */
export const STREAM_IDLE: StreamState = {
  status: 'idle',
  streaming: false,
  warnings: [],
  added: NONE,
};

/** True for a value that holds an answer: text with something in it, or
 *  a document. Absent, empty and blank text, and `null`, do not. */
function holds(source: unknown): boolean {
  if (typeof source === 'string') return source.trim() !== '';
  return typeof source === 'object' && source !== null;
}

/** A document handed over as a value, read back from its JSON. */
function readDoc(text: string): { doc: DiagramDoc } | null {
  try {
    return { doc: JSON.parse(text) as DiagramDoc };
  } catch {
    return null;
  }
}

/** One writing, from `streaming` turning true to its end. */
interface Writing {
  /** The text that holds something, as the stream is given it. */
  text: string | null;
  /** `doc` when the answer arrives as documents, `text` otherwise, fixed
   *  by the first value that holds something. */
  form: 'text' | 'doc' | null;
  read: Kind['read'] | undefined;
  settle: 'fresh' | 'keep' | undefined;
  extend: boolean | StreamExtend | undefined;
  /** With `extend`: the canvas when `streaming` turned true, which is what
   *  the host sent, and so what the answer may refer to. */
  opening: DiagramDoc | undefined;
  stream: Stream | null;
  session: EditorSession | null;
  /** The host said the text is all there before the stream was made. */
  ending: boolean;
  /** Ended or let go: nothing more is made for it. */
  gone: boolean;
  /** `onStreamingEnd` has been called for it. */
  told: boolean;
  /** The root left: nothing is called for it. */
  silent: boolean;
  off: (() => void)[];
}

/**
 * The writings of one `EditorRoot`. `loadStream` loads `@drawsmith/dom/stream`
 * the first time it is needed. @internal
 */
export function createRootStreaming(
  store: () => DiagramStore,
  editors: EditorSlot,
  handlers: () => StreamingHandlers,
  loadStream: () => Promise<StreamModule> = () =>
    import('@drawsmith/dom/stream')
): RootStreaming {
  const listeners = new Set<() => void>();
  let state: StreamState = STREAM_IDLE;
  /** The writing that is open, if any. */
  let open: Writing | null = null;
  /** The newest writing, which the state reports. */
  let latest: Writing | null = null;
  /** A writing ended as stopped while `streaming` stayed true. */
  let held = false;
  let wanted = false;
  let module: Promise<StreamModule> | null = null;
  const said = { ignored: false, idle: false };

  function publish(next: StreamState): void {
    if (next === state) return;
    state = next;
    for (const fn of [...listeners]) fn();
  }

  function begin(): Writing {
    // The writing before, once it has been told of, reports nothing more.
    if (latest?.told) {
      for (const off of latest.off) off();
      latest.off = [];
    }
    const w: Writing = {
      text: null,
      form: null,
      read: undefined,
      settle: undefined,
      extend: undefined,
      opening: undefined,
      stream: null,
      session: null,
      ending: false,
      gone: false,
      told: false,
      silent: false,
      off: [],
    };
    open = w;
    latest = w;
    publish({ ...STREAM_IDLE, status: 'loading', streaming: true });
    return w;
  }

  /** Makes the stream once there is a session, the module and text. */
  function make(w: Writing): void {
    if (w.gone || w.stream || w.text === null) return;
    module ??= loadStream();
    module.then(
      mod => {
        if (w.gone || w.stream || w.text === null) return;
        const session = editors.first();
        if (!session) {
          // A writing needs a session to measure and place: it waits for
          // the first canvas.
          const off = editors.subscribe(() => {
            if (!editors.first()) return;
            off();
            make(w);
          });
          w.off.push(off);
          return;
        }
        const read = w.form === 'doc' ? readDoc : w.read;
        const s = mod.createStream(session, {
          ...(read ? { read } : {}),
          ...(w.settle ? { settle: w.settle } : {}),
          ...(w.extend ? { extend: w.extend, opening: w.opening } : {}),
        });
        w.stream = s;
        w.session = session;
        w.off.push(
          s.subscribe(() => heard(w)),
          // A canvas that leaves takes its session: the writing ends.
          editors.subscribe(() => {
            if (!editors.joined().includes(session)) s.stop();
          })
        );
        s.setSource(w.text);
        if (w.ending) s.end();
        heard(w);
      },
      () => {
        // The module did not load: tried again by the next writing.
        module = null;
        if (!w.gone) end(w, 'stopped', 'error');
      }
    );
  }

  /** The stream of `w` changed. */
  function heard(w: Writing): void {
    const s = w.stream;
    if (!s || w.silent) return;
    const now = s.getState();
    if (w === latest)
      publish(
        now.streaming && now.status === 'idle'
          ? { ...now, status: 'loading' }
          : now
      );
    if (now.ended && !w.told) told(w, now.ended, now);
  }

  /** `w` ended: the root lets it go and tells the host once. */
  function told(w: Writing, ended: StreamEnded, now: StreamState): void {
    w.told = true;
    w.gone = true;
    if (open === w) {
      open = null;
      held = ended === 'stopped' && wanted;
    }
    if (w !== latest) {
      for (const off of w.off) off();
      w.off = [];
    }
    if (w.silent) return;
    handlers().onStreamingEnd?.(store().getState().doc, {
      ended,
      status: now.status,
      added: now.added,
      warnings: now.warnings,
    });
  }

  /** Ends `w` before its stream was made, or through it. */
  function end(w: Writing, how: StreamEnded, status?: StreamStatus): void {
    if (w.stream) {
      if (how === 'complete') w.stream.end();
      else w.stream.stop();
      return;
    }
    if (how === 'complete' && w.text !== null) {
      // Text came and the stream is still being made: it ends as soon as
      // it is.
      w.ending = true;
      if (open === w) open = null;
      return;
    }
    w.gone = true;
    for (const off of w.off) off();
    w.off = [];
    const now: StreamState = {
      ...STREAM_IDLE,
      status: status ?? (how === 'complete' ? 'empty' : 'idle'),
      ended: how,
    };
    if (w === latest) publish(now);
    told(w, how, now);
  }

  /** Takes in a value that holds something. */
  function take(w: Writing, source: unknown): void {
    const form = typeof source === 'string' ? 'text' : 'doc';
    w.form ??= form;
    if (w.form !== form) return;
    const text = form === 'text' ? (source as string) : JSON.stringify(source);
    w.text = text;
    if (w.stream) w.stream.setSource(text);
    else make(w);
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    stop() {
      const w = open;
      if (!w) return false;
      handlers().onStopStreaming?.();
      // The host may have stopped it from its own callback.
      if (open === w) end(w, 'stopped');
      return true;
    },
    update({ source, streaming, read, settle, extend }) {
      wanted = streaming;
      if (held) {
        if (!streaming) held = false;
        else if (holds(source) && !said.ignored) {
          said.ignored = true;
          console.warn(
            'Drawsmith: the writing was stopped, so `source` is ignored until `streaming` has been false in one render.'
          );
        }
        return;
      }
      let w = open;
      if (!w) {
        if (!streaming) {
          if (holds(source) && !said.idle) {
            said.idle = true;
            console.warn(
              'Drawsmith: `source` on the editor is read only while `streaming` is true. To open a finished diagram, pass it as `defaultDoc`, or add it with `useImportDoc().beside`.'
            );
          }
          return;
        }
        w = begin();
        w.read = read;
        w.settle = settle;
        if (extend) {
          w.extend = extend;
          w.opening = store().getState().doc;
        }
      }
      if (source === null) {
        end(w, 'stopped');
        held = streaming;
        return;
      }
      if (holds(source)) take(w, source);
      if (!streaming) {
        end(w, 'complete');
        // One render with `streaming` false ends the writing: a later
        // answer is a writing of its own, even before this one has read
        // its last line.
        if (open === w) open = null;
      }
    },
    detach() {
      for (const w of new Set([open, latest])) {
        if (!w) continue;
        w.silent = true;
        w.gone = true;
        for (const off of w.off) off();
        w.off = [];
        w.stream?.stop();
      }
      open = null;
      latest = null;
      held = false;
      publish(STREAM_IDLE);
    },
  };
}
