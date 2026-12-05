// The router's timings, written so the same code runs in Bun and, bundled,
// in a browser page: it uses only the router, the border cost the editing
// router gives it and `performance.now`.
import { createRouter, routeEdges } from '../../../src/router/index.ts';
import type { Obstacle, RouteInput } from '../../../src/router/types.ts';
import { FRAME_BORDER_COST } from '../../../src/routing/frames.ts';

/** Routing time each drag frame gets; spreading and settling what was
 *  rerouted come after it, within the same frame. */
export const BUDGET = 5;

export interface Spread {
  median: number;
  p95: number;
  max: number;
}

export interface Timings {
  name: string;
  nodes: number;
  edges: number;
  /** Routing every edge from scratch, median of three runs. */
  full: number;
  /** One ordinary node dragged, with BUDGET ms of routing per frame. */
  typical?: { id: string; degree: number; frames: Spread };
  /** The busiest node dragged, with BUDGET ms of routing per frame. */
  hub?: { id: string; degree: number; frames: Spread; drop: number };
}

function spread(times: number[]): Spread {
  const s = [...times].sort((a, b) => a - b);
  const at = (q: number) =>
    s[Math.min(s.length - 1, Math.floor(q * s.length))] as number;
  return { median: at(0.5), p95: at(0.95), max: s[s.length - 1] as number };
}

/** Moves `id` 5 right and 3 down per frame for 60 frames. */
function drag(
  input: RouteInput,
  id: string,
  budget: number | undefined
): { frames: Spread; drop: number } {
  // As the editing router does: with frames, a search pays for running
  // beside a border.
  const router = createRouter(
    input,
    (input.frames?.length ?? 0) > 0 ? { borderCost: FRAME_BORDER_COST } : {}
  );
  const { outline: _, ...o } = input.obstacles.find(
    x => x.id === id
  ) as Obstacle;
  const times: number[] = [];
  for (let i = 0; i < 60; i++) {
    o.x += 5;
    o.y += 3;
    const t = performance.now();
    router.move([{ ...o }]);
    router.step(
      budget === undefined ? undefined : () => performance.now() - t > budget
    );
    times.push(performance.now() - t);
  }
  const t = performance.now();
  router.settle();
  return { frames: spread(times), drop: performance.now() - t };
}

export function measure(
  name: string,
  input: RouteInput,
  drags: boolean
): Timings {
  const full: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    routeEdges(input);
    full.push(performance.now() - t);
  }
  const out: Timings = {
    name,
    nodes: input.obstacles.length,
    edges: input.edges.length,
    full: spread(full).median,
  };
  if (!drags) return out;
  const degree = new Map<string, number>();
  for (const e of input.edges)
    for (const id of new Set([e.from.id, e.to.id]))
      degree.set(id, (degree.get(id) ?? 0) + 1);
  const ids = [...degree].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const [typical, td] = ids[ids.length >> 1] as [string, number];
  const [hub, hd] = ids[ids.length - 1] as [string, number];
  out.typical = {
    id: typical,
    degree: td,
    frames: drag(input, typical, BUDGET).frames,
  };
  const h = drag(input, hub, BUDGET);
  out.hub = { id: hub, degree: hd, frames: h.frames, drop: h.drop };
  return out;
}
