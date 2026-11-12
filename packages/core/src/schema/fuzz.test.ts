import { afterAll, describe, expect, it } from 'vitest';

import { here, listFiles, readText } from './test-files';
import { fastest } from './test-timing';
import { validateDoc } from './validate';

/* Model-style garbage: wrong types, nulls, deep nesting, huge strings,
   prototype keys, cycles. validateDoc must never throw and must never touch
   Object.prototype. Seeded, so a failure reproduces. */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261111);
const pick = <T>(xs: readonly T[]): T =>
  xs[Math.floor(rand() * xs.length)] as T;

const KEYS = [
  'id',
  'label',
  'shape',
  'x',
  'y',
  'w',
  'h',
  'group',
  'style',
  'meta',
  'from',
  'to',
  'nodes',
  'edges',
  'groups',
  'version',
  'parent',
  'color',
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'hasOwnProperty',
  '',
  ' ',
  '😀',
  'compartments',
  'waypoints',
  'messageRange',
  'lifeline',
];

function deep(depth: number, array: boolean): unknown {
  let v: unknown = 'bottom';
  for (let i = 0; i < depth; i++) v = array ? [v] : { k: v };
  return v;
}

const LEAVES: readonly unknown[] = [
  null,
  undefined,
  0,
  -0,
  1,
  -1,
  1.5,
  1e308,
  -1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  true,
  false,
  '',
  'a',
  '#fff',
  'teal',
  'rect',
  'custom:x',
  '1',
  'x'.repeat(200_000),
  '\u0000‮',
  10n,
  Symbol('s'),
  () => 1,
  new Date(0),
  /re/,
  new Map(),
  new Set([1]),
];

function garbage(depth = 0): unknown {
  const r = rand();
  if (depth > 4 || r < 0.35) return pick(LEAVES);
  if (r < 0.45) return deep(Math.floor(rand() * 20_000), rand() < 0.5);
  if (r < 0.7) {
    const n = Math.floor(rand() * 6);
    return Array.from({ length: n }, () => garbage(depth + 1));
  }
  if (r < 0.75) {
    const cyclic: Record<string, unknown> = { id: 'c' };
    cyclic.self = cyclic;
    cyclic.meta = { loop: cyclic };
    return cyclic;
  }
  const o: Record<string, unknown> = Object.create(
    rand() < 0.1 ? null : Object.prototype
  );
  const n = Math.floor(rand() * 6);
  for (let i = 0; i < n; i++) {
    const key = pick(KEYS);
    Object.defineProperty(o, key, {
      value: garbage(depth + 1),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return o;
}

/** Replaces one random value somewhere in `doc` with garbage. */
function mutate(doc: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
  let at: unknown = copy;
  for (let i = 0; i < 4; i++) {
    if (typeof at !== 'object' || at === null) break;
    const keys = Object.keys(at);
    if (keys.length === 0) break;
    const key = pick(keys);
    if (rand() < 0.4 || i === 3) {
      (at as Record<string, unknown>)[key] = garbage();
      break;
    }
    at = (at as Record<string, unknown>)[key];
  }
  return copy;
}

const fixtures = listFiles(here('fixtures/valid'), '.json').map(
  f => JSON.parse(readText(f)) as unknown
);
const protoKeys = Object.getOwnPropertyNames(Object.prototype).sort();

function expectWellFormed(input: unknown): void {
  const result = validateDoc(input);
  if (result.ok) {
    expect(result.doc).toBe(input);
    return;
  }
  expect(result.issues.length).toBeGreaterThan(0);
  for (const issue of result.issues) {
    expect(typeof issue.path).toBe('string');
    expect(typeof issue.code).toBe('string');
    expect(typeof issue.message).toBe('string');
  }
}

// Thousands of random inputs per test: quick on an idle machine, but well
// past the default five seconds when the suite shares a busy one.
describe('fuzz', { timeout: 60_000 }, () => {
  afterAll(() => {
    // Nothing leaked onto Object.prototype.
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(
      protoKeys
    );
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('never throws on pure garbage', () => {
    for (let i = 0; i < 2_000; i++) expectWellFormed(garbage());
  });

  it('never throws on garbage inside documents', () => {
    for (let i = 0; i < 3_000; i++)
      expectWellFormed({
        version: 1,
        nodes: [garbage(), { id: 'a', label: garbage(), style: garbage() }],
        edges: [{ id: 'e', from: 'a', to: garbage(), meta: garbage() }],
        groups: [garbage()],
        meta: garbage(),
      });
  });

  it('never throws on mutated valid documents', () => {
    for (let i = 0; i < 3_000; i++) expectWellFormed(mutate(pick(fixtures)));
  });

  it('refuses prototype keys from JSON without polluting', () => {
    const texts = [
      '{"__proto__":{"polluted":1},"version":1,"nodes":[],"edges":[]}',
      '{"version":1,"nodes":[{"id":"a","__proto__":{"polluted":1}}],"edges":[]}',
      '{"version":1,"nodes":[],"edges":[],"meta":{"a":{"__proto__":{"polluted":1}}}}',
      '{"version":1,"nodes":[{"id":"a","style":{"__proto__":{"color":"teal"}}}],"edges":[]}',
      '{"version":1,"nodes":[],"edges":[],"groups":[{"id":"constructor","parent":"prototype"},{"id":"prototype"}]}',
    ];
    const results = texts.map(t => validateDoc(JSON.parse(t)));
    for (const r of results.slice(0, 4)) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues.map(i => i.code)).toContain('forbidden-key');
    }
    // Ids that name Object.prototype members are ordinary ids.
    expect(results[4]?.ok).toBe(true);
  });

  it('handles a 100,000-deep meta and a 1 MB label quickly', () => {
    const doc = {
      version: 1,
      nodes: [{ id: 'a', label: 'x'.repeat(1_000_000) }],
      edges: [],
      meta: deep(100_000, false) as Record<string, unknown>,
    };
    // CPU time, the fastest of three runs (see test-timing.ts).
    const ms = fastest(() => expectWellFormed(doc), { runs: 3, warmUp: false });
    expect(ms).toBeLessThan(1_000);
  });
});
