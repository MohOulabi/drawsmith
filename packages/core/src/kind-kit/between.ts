/* A move that puts a kind's things in one of the gaps between its other
   things: an event between two events, a card between two cards. The
   kind says where the gaps are and what landing in one runs; the drag,
   the line in the gap, the arrow keys and what is said come from that. */

import type { Rect } from '../geometry/types';
import type { KindContext, Landing, Move, Way } from '../kinds/moves';
import type { Id, Point } from '../model/types';

/** One place the things being moved may land in. */
export interface Gap {
  /** The line drawn in the gap while the pointer is held there. */
  readonly line: { readonly from: Point; readonly to: Point };
  /** Where the pointer counts as in this gap. Absent in every gap: the
   *  gap whose line is nearest the pointer is taken, so a drop always
   *  lands. With areas, a pointer in none of them lands nowhere. */
  readonly area?: Rect;
  /** The element lit while the pointer is held here, as `Landing.into`. */
  readonly into?: Id;
  /** The words for landing here, as `Landing.word`. */
  readonly word?: string;
  /** True for the gap the things already stand in: a drop here changes
   *  nothing, and an arrow key starts from here. */
  readonly here?: boolean;
}

/** What `between` is given. */
export interface GapsOptions<G extends Gap = Gap>
  extends Pick<Move, 'of' | 'grip' | 'keys'> {
  /**
   * The gaps the things `ids` may land in, in the order an arrow key
   * walks them: Left and Up to the gap before, Right and Down to the gap
   * after, Left and Right the other way round in a unit drawn right to
   * left. Asked once a drag, of the unit as it stood at the press
   * (`ctx.start`), and once a key press.
   */
  gaps(ctx: KindContext, ids: readonly Id[]): readonly G[];
  /** What landing in `gap` runs, as `Landing.run`. */
  apply(gap: G, ctx: KindContext, ids: readonly Id[]): Landing['run'];
}

/** The key the gaps of one drag are kept under in a move's memo. */
const KEPT = 'between:gaps';

/** How far `p` is from the stretch from `a` to `b`, squared. */
function away(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t =
    len === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  const x = a.x + t * dx - p.x;
  const y = a.y + t * dy - p.y;
  return x * x + y * y;
}

/** The gap of `gaps` a pointer at `at` is in. */
function gapAt<G extends Gap>(gaps: readonly G[], at: Point): G | undefined {
  if (gaps.some(g => g.area)) {
    return gaps.find(g => {
      const r = g.area;
      return (
        r !== undefined &&
        at.x >= r.x &&
        at.x <= r.x + r.w &&
        at.y >= r.y &&
        at.y <= r.y + r.h
      );
    });
  }
  let best: G | undefined;
  let far = Number.POSITIVE_INFINITY;
  for (const g of gaps) {
    const d = away(at, g.line.from, g.line.to);
    if (d < far) {
      far = d;
      best = g;
    }
  }
  return best;
}

/**
 * A move that lands a kind's things in one of the gaps the kind names:
 * while dragging, the gap under or nearest the pointer shows its line,
 * and the drop runs what `apply` gives for it. An arrow key takes the
 * things to the gap before or after the one they stand in.
 */
export function between<G extends Gap = Gap>(options: GapsOptions<G>): Move {
  const { gaps, apply, ...rest } = options;
  const landing = (
    gap: G,
    ctx: KindContext,
    ids: readonly Id[]
  ): Landing | null => {
    if (gap.here) return null;
    const run = apply(gap, ctx, ids);
    return {
      ...(run !== undefined ? { run } : {}),
      line: gap.line,
      ...(gap.into !== undefined ? { into: gap.into } : {}),
      ...(gap.word !== undefined ? { word: gap.word } : {}),
    };
  };
  return {
    ...rest,
    land(ctx, ids, pointer) {
      let all = ctx.memo[KEPT] as readonly G[] | undefined;
      if (!all) {
        all = gaps(ctx, ids);
        ctx.memo[KEPT] = all;
      }
      const gap = gapAt(all, pointer.at);
      return gap ? landing(gap, ctx, ids) : null;
    },
    step(ctx, ids, way: Way) {
      const all = gaps(ctx, ids);
      const at = all.findIndex(g => g.here);
      if (at < 0) return null;
      const back = ctx.direction === 'RL';
      const by =
        way === 'up' || way === (back ? 'right' : 'left')
          ? -1
          : way === 'down' || way === (back ? 'left' : 'right')
            ? 1
            : 0;
      const gap = all[at + by];
      return gap && by !== 0 ? landing(gap, ctx, ids) : null;
    },
  };
}
