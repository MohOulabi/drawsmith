/* A move that slides a kind's thing along one axis: a milestone along
   its line, a bar's end along its row. The kind says how far it may go,
   where it stops and why, the places that pull it, and what a value
   runs; the drag, the stop with its words, the guide of a pull that
   holds, the arrow keys and what is said come from that. */

import type { KindContext, Landing, Move, Pointer } from '../kinds/moves';
import type { Id } from '../model/types';

/** How far a slide may go: the least and the greatest value. Either may
 *  be left out for no end that way. */
export interface SlideRange {
  readonly from?: number;
  readonly to?: number;
}

/** A value a slide cannot pass, with the words for why. It holds what
 *  comes to it from the side the thing started on; a thing that starts
 *  exactly on one is held by the range alone. */
export interface SlideStop {
  readonly at: number;
  /** Shown at the stop and said at the drop: "Stops at Launch". */
  readonly word: string;
}

/** What `slide` is given. */
export interface SlideOptions extends Pick<Move, 'of' | 'grip' | 'keys'> {
  /** The axis the thing slides along. */
  readonly axis: 'x' | 'y';
  /** Whether each frame is run as the pointer moves; see `Move.live`.
   *  Absent: true, since a slide is seen as it goes. */
  readonly live?: Move['live'];
  /** The value the thing has at the press, in the diagram's units along
   *  the axis. Absent: the middle of the first thing's box as drawn at
   *  the press. */
  value?(ctx: KindContext, ids: readonly Id[]): number;
  /** How far it may go. Absent: any distance. */
  range?(ctx: KindContext, ids: readonly Id[]): SlideRange;
  /** The values it cannot pass, each with the words for why. Absent:
   *  none. */
  stops?(ctx: KindContext, ids: readonly Id[]): readonly SlideStop[];
  /** The values that pull it when it comes within the pointer's reach.
   *  Absent: none. */
  snaps?(ctx: KindContext, ids: readonly Id[]): readonly number[];
  /** How far one press of an arrow key along the axis takes it. Absent:
   *  10. With Shift it goes to the next pull or stop that way. */
  readonly step?: number;
  /** The words for a value, shown at the grip while held where nothing
   *  stops it. Absent: none. */
  word?(value: number, ctx: KindContext, ids: readonly Id[]): string;
  /** What a value runs, as `Landing.run`. */
  apply(value: number, ctx: KindContext, ids: readonly Id[]): Landing['run'];
}

/** The key the value at the press is kept under in a move's memo. */
const FROM = 'slide:from';
/** How far a pull's guide reaches past the thing each side. */
const GUIDE_OUT = 12;

/**
 * A move that slides a kind's thing along one axis: it follows the
 * pointer within its range, takes a place that pulls it when near, and
 * stops where the kind says, showing the words for why. An arrow key
 * along the axis moves it a step.
 */
export function slide(options: SlideOptions): Move {
  const { axis, of, grip, keys } = options;
  const start = (ctx: KindContext, ids: readonly Id[]): number => {
    if (options.value) return options.value(ctx, ids);
    const b = ctx.start.boxes.get(ids[0] as Id);
    return b ? (axis === 'x' ? b.x + b.w / 2 : b.y + b.h / 2) : 0;
  };
  /** `wanted` kept within the range and the stops either side of where
   *  it started, with the stop that holds it. */
  const held = (
    ctx: KindContext,
    ids: readonly Id[],
    from: number,
    wanted: number
  ): { value: number; stop: SlideStop | null } => {
    let value = wanted;
    let stop: SlideStop | null = null;
    for (const s of options.stops?.(ctx, ids) ?? []) {
      // A stop holds only what tries to pass it from the side it started.
      if (s.at > from && value > s.at) {
        value = s.at;
        stop = s;
      } else if (s.at < from && value < s.at) {
        value = s.at;
        stop = s;
      }
    }
    const range = options.range?.(ctx, ids);
    if (range?.from !== undefined && value < range.from) {
      value = range.from;
      stop = null;
    }
    if (range?.to !== undefined && value > range.to) {
      value = range.to;
      stop = null;
    }
    return { value, stop };
  };
  /** The landing for `value`, with a stop or a pull that holds. */
  const landing = (
    ctx: KindContext,
    ids: readonly Id[],
    value: number,
    stop: SlideStop | null,
    pulled: boolean
  ): Landing => {
    const b = ctx.start.boxes.get(ids[0] as Id);
    // Across the axis: where the stop's bar and the guide stand.
    const mid = b ? (axis === 'x' ? b.y + b.h / 2 : b.x + b.w / 2) : 0;
    const half = b ? (axis === 'x' ? b.h : b.w) / 2 : 0;
    const run = options.apply(value, ctx, ids);
    const word = stop?.word ?? options.word?.(value, ctx, ids);
    return {
      ...(run !== undefined ? { run } : {}),
      ...(stop
        ? {
            stop: {
              at: axis === 'x' ? { x: value, y: mid } : { x: mid, y: value },
              word: stop.word,
            },
          }
        : {}),
      ...(pulled
        ? {
            guides: [
              {
                axis,
                at: value,
                from: mid - half - GUIDE_OUT,
                to: mid + half + GUIDE_OUT,
              },
            ],
          }
        : {}),
      ...(word !== undefined ? { word } : {}),
    };
  };
  return {
    ...(of ? { of } : {}),
    ...(grip !== undefined ? { grip } : {}),
    ...(keys !== undefined ? { keys } : {}),
    live: options.live ?? true,
    land(ctx, ids, pointer: Pointer) {
      // Where it was at the press: in a live slide every later frame
      // reads a document the frame before has changed.
      if (typeof ctx.memo[FROM] !== 'number') ctx.memo[FROM] = start(ctx, ids);
      const from = ctx.memo[FROM] as number;
      let wanted = from + pointer.by[axis];
      let pulled = false;
      if (pointer.pull && pointer.reach > 0) {
        let near = pointer.reach;
        for (const s of options.snaps?.(ctx, ids) ?? []) {
          const d = Math.abs(from + pointer.by[axis] - s);
          if (d <= near) {
            near = d;
            wanted = s;
            pulled = true;
          }
        }
      }
      const { value, stop } = held(ctx, ids, from, wanted);
      return landing(ctx, ids, value, stop, pulled && value === wanted);
    },
    step(ctx, ids, way, far) {
      const sign =
        axis === 'x'
          ? way === 'left'
            ? -1
            : way === 'right'
              ? 1
              : 0
          : way === 'up'
            ? -1
            : way === 'down'
              ? 1
              : 0;
      if (sign === 0) return null;
      const from = start(ctx, ids);
      let wanted = from + sign * (options.step ?? 10);
      if (far) {
        // The next pull or stop that way, else the end of the range.
        const range = options.range?.(ctx, ids);
        const places = [
          ...(options.snaps?.(ctx, ids) ?? []),
          ...(options.stops?.(ctx, ids) ?? []).map(s => s.at),
          ...(range?.from !== undefined ? [range.from] : []),
          ...(range?.to !== undefined ? [range.to] : []),
        ].filter(p => sign * (p - from) > 0);
        if (places.length === 0) return null;
        wanted = sign > 0 ? Math.min(...places) : Math.max(...places);
      }
      const { value, stop } = held(ctx, ids, from, wanted);
      if (value === from && !stop) return null;
      // A key that went as far as a stop says the stop's words.
      const reached =
        stop ??
        (far
          ? (options.stops?.(ctx, ids) ?? []).find(s => s.at === value)
          : undefined) ??
        null;
      return landing(ctx, ids, value, reached, false);
    },
  };
}
