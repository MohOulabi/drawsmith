// A fingerprint of the router's output, written so the same code runs in
// Bun, Node and, bundled, a browser page: the JSON of every route, hashed
// with FNV-1a over its characters, which needs nothing from the engine.
import { createRouter, routeEdges } from '../../../src/router/index.ts';
import type { Obstacle, RouteInput } from '../../../src/router/types.ts';

function fnv(text: string, h: number): number {
  let x = h;
  for (let i = 0; i < text.length; i++) {
    x ^= text.charCodeAt(i);
    x = Math.imul(x, 0x01000193) >>> 0;
  }
  return x;
}

/** Routes every input from scratch, and drags the first obstacle of each
 *  for ten frames before settling, and hashes all of it. */
export function fingerprint(inputs: RouteInput[]): string {
  let h = 0x811c9dc5;
  let size = 0;
  for (const input of inputs) {
    const json = JSON.stringify(routeEdges(input));
    h = fnv(json, h);
    size += json.length;
    const first = input.obstacles[0];
    if (!first) continue;
    const router = createRouter(input);
    const { outline: _, ...o } = first as Obstacle;
    for (let i = 0; i < 10; i++) {
      o.x += 5;
      o.y += 3;
      router.move([{ ...o }]);
      router.step();
    }
    const dragged = JSON.stringify(router.settle());
    h = fnv(dragged, h);
    size += dragged.length;
  }
  return `${h.toString(16).padStart(8, '0')} over ${size} characters`;
}
