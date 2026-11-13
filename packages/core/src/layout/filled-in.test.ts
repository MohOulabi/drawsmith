import { describe, expect, it } from 'vitest';
import type { NodeBox } from '../geometry/types';
import type { Id } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { overlaps } from './test-checks';
import { growByLines } from './test-growing';

/* Class and ER diagrams that name their boxes in relations first and fill
   them in later, arriving a line at a time, each drawing grown from the
   one before. */

const CORPUS = here('../../../../corpus/mermaid');
const FILES = [
  ...listFiles(`${CORPUS}/er`, '.mmd'),
  ...listFiles(`${CORPUS}/class`, '.mmd'),
].map(f => [f.slice(CORPUS.length + 1), readText(f)] as [string, string]);

/** Whether box `b` holds all of box `a`. */
function grew(a: NodeBox, b: NodeBox): boolean {
  return (
    b.x <= a.x && b.y <= a.y && b.x + b.w >= a.x + a.w && b.y + b.h >= a.y + a.h
  );
}

describe('a box filled in after it was named', () => {
  it.each(FILES)(
    '%s: makes room once, not each time a neighbour is filled in',
    async (_, text) => {
      const steps = await growByLines(text);
      const moves = new Map<Id, number>();
      const problems: string[] = [];
      for (let i = 1; i < steps.length; i++) {
        const was = new Map(steps[i - 1]?.geometry.nodes.map(n => [n.id, n]));
        const now = steps[i]?.geometry.nodes ?? [];
        for (const n of now) {
          const p = was.get(n.id);
          if (p && !grew(p, n)) moves.set(n.id, (moves.get(n.id) ?? 0) + 1);
        }
        for (let a = 0; a < now.length; a++)
          for (let b = a + 1; b < now.length; b++)
            if (overlaps(now[a] as NodeBox, now[b] as NodeBox))
              problems.push(`${now[a]?.id} over ${now[b]?.id}`);
      }
      expect(problems).toEqual([]);
      // A box moves when it is filled in and finds room, or, when it
      // would have to jump past another to fit, when a neighbour pushes it
      // clear; in these diagrams that is at most twice.
      expect(Math.max(0, ...moves.values())).toBeLessThanOrEqual(2);
    }
  );
});
