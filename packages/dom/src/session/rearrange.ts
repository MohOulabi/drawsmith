// Tidying and laying out again through the session. Tidy up straightens
// the picture where it is drawn, at once, from the boxes and titles as
// drawn; Auto layout lays the diagram or the selection out afresh in the
// layout worker while the canvas stays live, and writes the places as
// one undo step. Both draw the picture again so what moved glides.

import type { Id, Point } from '@drawsmith/core';
import {
  type AutoLayoutArgs,
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
  type Command,
  canTidy,
  contextFor,
  type DiagramStore,
  lookup,
  type TidyArgs,
  type TidySelectionArgs,
  tidy as wholeTidy,
} from '@drawsmith/core/edit';
import {
  type BuildSceneOptions,
  type MeasureOptions,
  measure,
} from '@drawsmith/core/svg';
import type { TextMeasurer } from '@drawsmith/core/text';
import type { Labels } from '../labels';
import { type AutoLayoutOptions, layOutAgain } from './auto-layout';
import { labeled, straightPath } from './carry';
import { Picture } from './picture';

/** What laying out again needs from the session. */
export interface RearrangeDeps {
  readonly store: DiagramStore;
  /** The options a scene is built with, kept up to date by the session. */
  readonly sceneOptions: BuildSceneOptions;
  picture(): Picture | null;
  measurer(): TextMeasurer | null;
  destroyed(): boolean;
  labels(): Labels;
  measureOptions(measurer: TextMeasurer): MeasureOptions;
  /** The layout options the session lays out with. */
  layoutOptions(): Pick<
    AutoLayoutOptions,
    | 'shapes'
    | 'routeLimit'
    | 'worker'
    | 'stackLeaves'
    | 'layouts'
    | 'defaultLayout'
    | 'kinds'
    | 'reading'
  >;
  /** The picture the next one glides from, or null for none. */
  glideFrom(picture: Picture | null): void;
  /** The nodes whose edges are routed once the next picture is shown. */
  rerouteNext(ids: readonly Id[] | null): void;
  /** Runs `fn` as the session's own write, which it does not draw. */
  writing<T>(fn: () => T): T;
  /** Shows `picture` in place of the one on screen. */
  adopt(picture: Picture): void;
  /** Says something in the status region. */
  say(text: string): void;
  /** Whether an auto layout runs changed. */
  busyChanged(): void;
}

/** Tidying and laying out again for one session. */
export interface Rearrange {
  /** Runs `tidy` or `tidySelection` with the boxes and titles as drawn;
   *  false when nothing changed. */
  tidy(run: Command<TidyArgs>, args: unknown): boolean;
  /** Starts an auto layout of the diagram (`whole`) or the selection;
   *  false when there is nothing to lay out. */
  autoLayout(whole: boolean, args: AutoLayoutArgs): boolean;
  /** Whether an auto layout runs. */
  busy(): boolean;
  /** Stops an auto layout that runs. */
  cancel(): void;
  /** Lays the nodes among `ids` out again as a set, put back centred where
   *  they were and moved off what is around them only as far as they
   *  must, and hands the places to `write`, which gives true when it wrote
   *  them; what moved glides. Nothing happens with fewer than two nodes or
   *  no room. */
  settle(
    ids: readonly Id[],
    write: (places: Record<Id, Point>) => boolean
  ): Promise<void>;
}

/** Makes tidying and laying out again for one session. */
export function createRearrange(deps: RearrangeDeps): Rearrange {
  const { store } = deps;
  let autoAbort: AbortController | null = null;

  /**
   * Tidies the diagram or the selection where it is drawn: the boxes and
   * frame titles as drawn go to the command, which works out the places
   * at once; the picture is then drawn again from the document as after
   * any edit, so only the edges at what moved, and those its new boxes
   * cross, are routed again, and the nodes glide to their places.
   */
  function tidy(run: Command<TidyArgs>, args: unknown): boolean {
    const p = deps.picture();
    if (!p || deps.destroyed()) return false;
    // Nothing it may move: every place is a rule's, and no spacing a
    // person gave is within its reach.
    const st = store.getState();
    const ctx = contextFor(st.doc, {
      selection: st.selection,
      entered: st.entered,
      policy: st.policy,
      layouts: st.layouts,
      defaultLayout: st.defaultLayout,
      kinds: st.kinds,
    });
    if (
      !canTidy(
        ctx,
        run === wholeTidy,
        (args as TidySelectionArgs | undefined)?.ids
      )
    )
      return false;
    const titles: Record<Id, { w: number; h: number }> = {};
    for (const t of p.measured.sizes.groupTitles)
      titles[t.id] = { w: t.w, h: t.h };
    deps.glideFrom(p);
    const pad = p.measured.sizes.framePadding;
    const out = store.run(run as Command<unknown>, {
      ...(args as object),
      titles,
      ...(pad === undefined ? {} : { framePadding: pad }),
    });
    if (!out.ok || !out.changed) {
      deps.glideFrom(null);
      return false;
    }
    // In a diagram too large to route while it is edited, the edges of
    // what moved are routed once the picture is shown.
    deps.rerouteNext(
      p.geometry.nodes
        .filter(b => {
          const n = lookup(store.getState().doc, b.id);
          return n?.kind === 'node' && (n.el.x !== b.x || n.el.y !== b.y);
        })
        .map(b => b.id)
    );
    return true;
  }

  /**
   * Lays the diagram, or the selection, out again (see `auto-layout.ts`) and
   * writes the places as one undo step. It runs in the layout worker and
   * the canvas stays live meanwhile; a second request cancels the first.
   * False when there is nothing to lay out.
   */
  function startAutoLayout(whole: boolean, args: AutoLayoutArgs): boolean {
    const p = deps.picture();
    if (!p || !deps.measurer() || deps.destroyed()) return false;
    const st = store.getState();
    const ctx = contextFor(st.doc, {
      selection: st.selection,
      entered: st.entered,
      layouts: st.layouts,
      defaultLayout: st.defaultLayout,
      kinds: st.kinds,
    });
    const req = autoLayoutRequest(ctx, whole, args);
    if (!req) return false;
    // A sequence diagram's spacing given back, and nothing else: no
    // layout to wait for.
    if (req.nodes.length === 0) {
      deps.glideFrom(p);
      const out = store.run(whole ? autoLayout : autoLayoutSelection, {
        ...args,
        places: {},
      });
      if (!out.ok || !out.changed) deps.glideFrom(null);
      return out.ok && out.changed;
    }
    autoAbort?.abort();
    const abort = new AbortController();
    autoAbort = abort;
    deps.busyChanged();
    void runAutoLayout(whole, args, abort).finally(() => {
      if (autoAbort !== abort) return;
      autoAbort = null;
      if (deps.destroyed()) return;
      deps.busyChanged();
    });
    return true;
  }

  async function runAutoLayout(
    whole: boolean,
    args: AutoLayoutArgs,
    abort: AbortController
  ): Promise<void> {
    for (;;) {
      const p = deps.picture();
      const m = deps.measurer();
      if (!p || !m) return;
      const st = store.getState();
      const measured =
        p.doc === st.doc ? p.measured : measure(st.doc, deps.measureOptions(m));
      const laid = await layOutAgain(
        st.doc,
        st.selection,
        st.entered,
        whole,
        args,
        measured.sizes,
        {
          ...deps.layoutOptions(),
          signal: abort.signal,
          box: id => deps.picture()?.box(id),
          drawn: p.geometry,
          noRoom: whole
            ? deps.labels().autoLayoutLocked
            : deps.labels().autoLayoutNoRoom,
        }
      );
      if (abort.signal.aborted || deps.destroyed()) return;
      // The document changed while it was laid out: lay it out again.
      if (store.getState().version !== st.version) continue;
      if (typeof laid === 'string') deps.say(laid);
      if (!laid || typeof laid === 'string') return;
      const run = { ...args, places: laid.places };
      if (!laid.geometry) {
        // A selection: drawn again from the document, which routes only
        // the edges at what moved.
        deps.glideFrom(deps.picture());
        deps.rerouteNext(Object.keys(laid.places));
        const out = store.run(autoLayoutSelection, run);
        if (!out.ok || !out.changed) {
          deps.glideFrom(null);
          deps.rerouteNext(null);
        }
        return;
      }
      // The whole diagram: shown as laid out, with its own routes.
      const out = deps.writing(() => store.run(autoLayout, run));
      if (!out.ok || !out.changed) return;
      const doc = store.getState().doc;
      const geometry = laid.geometry;
      const labelSizes = new Map(
        measured.sizes.edgeLabels.map(l => [l.id, l.label])
      );
      const at = new Map(geometry.nodes.map(b => [b.id, b]));
      for (const id of laid.unrouted ?? []) {
        const e = doc.edges.find(x => x.id === id);
        const a = e && at.get(e.from);
        const b = e && at.get(e.to);
        if (a && b)
          geometry.edges.push(
            labeled(straightPath(id, a, b), labelSizes.get(id))
          );
      }
      const next = new Picture(doc, measured, geometry, deps.sceneOptions);
      next.carry(next.move(doc).deltas);
      next.redrawAll();
      deps.glideFrom(deps.picture());
      if (laid.unrouted?.length) {
        const ends = new Set<Id>();
        for (const id of laid.unrouted) {
          const e = doc.edges.find(x => x.id === id);
          if (e) ends.add(e.from).add(e.to);
        }
        deps.rerouteNext([...ends]);
      }
      deps.adopt(next);
      return;
    }
  }

  async function settle(
    ids: readonly Id[],
    write: (places: Record<Id, Point>) => boolean
  ): Promise<void> {
    const p = deps.picture();
    const m = deps.measurer();
    if (!p || !m || deps.destroyed() || ids.length < 2) return;
    const st = store.getState();
    const measured =
      p.doc === st.doc ? p.measured : measure(st.doc, deps.measureOptions(m));
    const laid = await layOutAgain(
      st.doc,
      ids,
      null,
      false,
      {},
      measured.sizes,
      {
        ...deps.layoutOptions(),
        signal: new AbortController().signal,
        box: id => deps.picture()?.box(id),
        drawn: p.geometry,
        noRoom: '',
      }
    );
    if (deps.destroyed() || !laid || typeof laid === 'string') return;
    deps.glideFrom(deps.picture());
    deps.rerouteNext(Object.keys(laid.places));
    if (!write(laid.places)) {
      deps.glideFrom(null);
      deps.rerouteNext(null);
    }
  }

  return {
    tidy,
    autoLayout: startAutoLayout,
    settle,
    busy: () => autoAbort !== null,
    cancel() {
      autoAbort?.abort();
    },
  };
}
