// The extensions attached to one session: attaching them in order, taking
// them off again, and keeping what one of them does wrong away from the
// editor. Each extension is given a context of its own, so whatever it
// listens to through the context, and what it adds to the store's policy,
// is let go when it is taken off, whether or not it lets go itself, and a
// context kept after that does nothing.

import type { DiagramStore } from '@drawsmith/core/edit';
import type { EditorExtension, ExtensionContext } from './extension';

/** Extensions already warned about, so each is warned about once. */
const WARNED = new WeakSet<EditorExtension>();

function warn(extension: EditorExtension, what: string, error: unknown): void {
  if (WARNED.has(extension)) return;
  WARNED.add(extension);
  const name = extension.name ? ` "${extension.name}"` : '';
  (
    globalThis as { console?: { warn?: (...data: unknown[]) => void } }
  ).console?.warn?.(
    `drawsmith: the editor extension${name} threw ${what}; the editor goes on without it.`,
    error
  );
}

/** Listening calls of the context, each giving back what stops it. */
type Listening = 'onPortClick' | 'onShown' | 'onView';

/** One extension attached: what takes it off. */
interface Attached {
  readonly extension: EditorExtension;
  readonly off: () => void;
}

/** What attaches a session's extensions and takes them off. */
export interface ExtensionHost {
  /** Takes off the extensions attached that `next` no longer holds, the
   *  last in the list first, then attaches those it holds that are not
   *  attached yet, in its order; matched by identity. */
  set(next: readonly EditorExtension[]): void;
}

/** Attaches extensions to `element` and `store` with contexts made from
 *  `base`. */
export function extensionHost(
  element: SVGSVGElement,
  store: DiagramStore,
  base: ExtensionContext
): ExtensionHost {
  let attached: Attached[] = [];

  function attach(extension: EditorExtension): Attached {
    let live = true;
    /** What stops each listener it was given through its context. */
    const stops = new Set<() => void>();
    const letGo = () => {
      live = false;
      for (const stop of [...stops]) stop();
    };
    /** Calls `fn` while the extension is attached; a throw is warned of
     *  and goes no further. */
    const guarded =
      <A extends unknown[]>(fn: (...args: A) => void, what: string) =>
      (...args: A): void => {
        if (!live) return;
        try {
          fn(...args);
        } catch (error) {
          warn(extension, what, error);
        }
      };
    /** A listening call of the context, with the listener guarded and
     *  its stop kept until the extension is taken off. */
    const listening = <L extends Listening>(name: L): ExtensionContext[L] =>
      ((listener: (value: never) => void, options?: unknown) => {
        if (!live) return () => {};
        const stop = (
          base[name] as (l: (value: never) => void, o?: unknown) => () => void
        )(guarded(listener, `in its ${name} listener`), options);
        const once = () => {
          if (stops.delete(once)) stop();
        };
        stops.add(once);
        return once;
      }) as ExtensionContext[L];
    const ctx: ExtensionContext = {
      toCanvas: (x, y) => base.toCanvas(x, y),
      toClient: (x, y) => base.toClient(x, y),
      visibleRect: () => base.visibleRect(),
      perform: action => live && base.perform(action),
      geometry: () => (live ? base.geometry() : null),
      layoutContext: () => base.layoutContext(),
      onPortClick: listening('onPortClick'),
      onShown: listening('onShown'),
      onView: listening('onView'),
      addPolicy(layer) {
        if (!live) return () => {};
        const stop = base.addPolicy(layer);
        const once = () => {
          if (stops.delete(once)) stop();
        };
        stops.add(once);
        return once;
      },
    };
    let off: (() => void) | undefined;
    try {
      const given = extension(element, store, ctx);
      if (typeof given === 'function') off = given;
    } catch (error) {
      warn(extension, 'while it was attached', error);
      letGo();
    }
    return {
      extension,
      off() {
        if (!live) return;
        try {
          off?.();
        } catch (error) {
          warn(extension, 'while it was taken off', error);
        }
        letGo();
      },
    };
  }

  return {
    set(next) {
      const left = [...attached];
      const kept: (Attached | EditorExtension)[] = [];
      for (const extension of next) {
        const i = left.findIndex(a => a.extension === extension);
        if (i < 0) kept.push(extension);
        else kept.push(left.splice(i, 1)[0] as Attached);
      }
      // What goes is gone before what comes is attached, so one that
      // replaces another never finds it still there.
      for (const a of left.reverse()) a.off();
      attached = kept.map(a => (typeof a === 'function' ? attach(a) : a));
    },
  };
}
