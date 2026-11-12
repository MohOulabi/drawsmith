/* Test support: a large flowchart, and a model of what objects cost in
   memory. Nothing in the package entry imports this. */

import type { DiagramDoc } from '../model/types';

/** `n` placed nodes with labels and sizes, a chain of edges plus some
 *  cross links, and one group per hundred nodes holding every third node. */
export function largeDoc(n: number): DiagramDoc {
  const nodes = [];
  const edges = [];
  const groups = [];
  for (let g = 0; g < n / 100; g++)
    groups.push({ id: `g${g}`, label: `Group ${g}` });
  for (let i = 0; i < n; i++)
    nodes.push({
      id: `n${i}`,
      label: `Node ${i}`,
      x: (i % 100) * 160,
      y: Math.floor(i / 100) * 120,
      w: 120,
      h: 60,
      ...(i % 3 === 0 ? { group: `g${i % (n / 100)}` } : {}),
      ...(i % 5 === 0 ? { style: { color: 'teal' } } : {}),
    });
  for (let i = 1; i < n; i++) {
    edges.push({ id: `e${i}`, from: `n${i - 1}`, to: `n${i}` });
    if (i % 2 === 0)
      edges.push({ id: `x${i}`, from: `n${i}`, to: `n${(i * 7) % n}` });
  }
  return { version: 1, nodes, edges, groups } as DiagramDoc;
}

/**
 * Bytes that `roots` keep alive beyond what `live` already holds, under a
 * model of V8 on 64-bit without pointer compression (Node's default, the
 * larger of the two layouts): an object is a 24-byte header and 8 bytes per
 * property, an array 32 bytes and 8 per element, a string 24 bytes and one
 * per character (rounded up to 8), a number that is not a small integer a
 * 16-byte box, except inside an array of numbers, which stores it unboxed.
 * A typed array is 64 bytes and its buffer. Every object and string is
 * counted once, and nothing reachable from `live` is counted. Deterministic,
 * so it cannot flake; a heap snapshot would measure the same objects at the
 * engine's real sizes.
 */
export function retainedBytes(roots: unknown, live: unknown): number {
  const liveObjects = new Set<object>();
  const liveStrings = new Set<string>();
  const mark = (v: unknown) => {
    if (typeof v === 'string') liveStrings.add(v);
    if (typeof v !== 'object' || v === null || liveObjects.has(v)) return;
    liveObjects.add(v);
    for (const x of Object.values(v)) mark(x);
  };
  mark(live);
  const seen = new Set<unknown>();
  let bytes = 0;
  const boxed = (x: unknown) =>
    typeof x === 'number' && !(Number.isInteger(x) && Math.abs(x) < 2 ** 30)
      ? 16
      : 0;
  const walk = (v: unknown) => {
    if (typeof v === 'string') {
      if (liveStrings.has(v) || seen.has(v)) return;
      seen.add(v);
      bytes += Math.ceil((24 + v.length) / 8) * 8;
      return;
    }
    if (typeof v !== 'object' || v === null) return;
    if (liveObjects.has(v) || seen.has(v)) return;
    seen.add(v);
    if (ArrayBuffer.isView(v)) {
      bytes += 64 + v.byteLength;
      return;
    }
    const values = Object.values(v);
    if (Array.isArray(v)) {
      bytes += 32 + 8 * v.length;
      if (!v.every(x => typeof x === 'number'))
        for (const x of values) bytes += boxed(x);
    } else {
      bytes += 24 + 8 * values.length;
      for (const x of values) bytes += boxed(x);
    }
    for (const x of values) walk(x);
  };
  walk(roots);
  return bytes;
}
