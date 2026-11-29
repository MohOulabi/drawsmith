import { afterAll, describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { fastest } from '../schema/test-timing';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';
import { COERCE_CODES } from './notes';
import { garbage, mulberry32, mutate, pick, validDoc } from './test-docs';

/* Model-style garbage, seeded so a failure reproduces. For every input:
   coerceDoc does not throw, its document validates, ids are unique, coercing
   it again changes nothing, and a second run gives the same bytes. */

const rand = mulberry32(20261113);
const fixtures = listFiles(here('../schema/fixtures/valid'), '.json').map(
  f => JSON.parse(readText(f)) as unknown
);
const protoKeys = Object.getOwnPropertyNames(Object.prototype).sort();

function ids(doc: DiagramDoc): string[] {
  return [
    ...doc.nodes.map(n => n.id),
    ...(doc.groups ?? []).map(g => g.id),
    ...doc.edges.map(e => e.id),
  ];
}

function check(input: unknown): void {
  const result = coerceDoc(input);
  const valid = validateDoc(result.doc);
  expect(valid.ok ? [] : valid.issues).toEqual([]);
  const all = ids(result.doc);
  expect(new Set(all).size).toBe(all.length);
  for (const n of result.notes) expect(COERCE_CODES).toContain(n.code);
  const bytes = JSON.stringify(result);
  expect(JSON.stringify(coerceDoc(input))).toBe(bytes);
  const again = coerceDoc(result.doc);
  expect(again.notes).toEqual([]);
  expect(JSON.stringify(again.doc)).toBe(JSON.stringify(result.doc));
}

// Thousands of random inputs per test: quick on an idle machine, but well
// past the default five seconds when the suite shares a busy one.
describe('fuzz', { timeout: 60_000 }, () => {
  afterAll(() => {
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(
      protoKeys
    );
    expect(({} as Record<string, unknown>).p).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('pure garbage', () => {
    for (let i = 0; i < 2_000; i++) check(garbage(rand));
  });

  it('garbage inside documents', () => {
    for (let i = 0; i < 2_000; i++)
      check({
        version: pick(rand, [1, undefined, 2, '1']),
        nodes: [
          garbage(rand),
          { id: 'a', label: garbage(rand), style: garbage(rand) },
          { id: garbage(rand), x: garbage(rand), y: 1, group: garbage(rand) },
          garbage(rand),
        ],
        edges: [
          { id: 'e', from: 'a', to: garbage(rand), meta: garbage(rand) },
          garbage(rand),
          { from: 'a', to: 'a', fromPort: garbage(rand) },
        ],
        groups: [garbage(rand), { id: 'a', group: garbage(rand) }],
        meta: garbage(rand),
        [pick(rand, ['links', 'extra', 'kind'])]: garbage(rand),
      });
  });

  it('mutated valid documents', () => {
    for (let i = 0; i < 2_000; i++)
      check(
        mutate(
          rand,
          rand() < 0.5
            ? pick(rand, fixtures)
            : validDoc(rand, 12, {
                backdrops: true,
                folds: true,
                opacity: true,
                stacks: true,
              })
        )
      );
  });

  it('documents with colliding, missing and odd ids', () => {
    const pool = ['a', 'b', 'a-2', 'n1', 'e1', 'g1', '', 7, 'x'.repeat(300)];
    for (let i = 0; i < 2_000; i++) {
      const el = () => {
        const o: Record<string, unknown> = {};
        if (rand() < 0.8) o.id = pick(rand, pool);
        return o;
      };
      const edge = () => ({
        ...el(),
        from: pick(rand, pool),
        to: pick(rand, pool),
      });
      const node = () => ({
        ...el(),
        group: pick(rand, pool),
        lifeline: pick(rand, pool),
        shape: pick(rand, ['lifeline', 'rect']),
      });
      check({
        nodes: Array.from({ length: Math.floor(rand() * 6) }, node),
        groups: Array.from({ length: Math.floor(rand() * 5) }, () => ({
          ...el(),
          group: pick(rand, pool),
        })),
        edges: Array.from({ length: Math.floor(rand() * 6) }, edge),
      });
    }
  });

  it('prototype keys from JSON, at any depth, without polluting', () => {
    const texts = [
      '{"__proto__":{"polluted":1},"nodes":[],"edges":[]}',
      '{"nodes":[{"id":"a","__proto__":{"polluted":1}}],"edges":[]}',
      '{"nodes":{"__proto__":{"label":"x"},"a":{}},"edges":[]}',
      '{"nodes":[{"id":"a","style":{"__proto__":{"color":"teal"},"padding":{"__proto__":1}}}],"edges":[]}',
      '{"nodes":[{"id":"a","wat":{"__proto__":{"polluted":1}}}],"edges":[]}',
      '{"nodes":[],"edges":[],"meta":{"a":[{"__proto__":{"polluted":1}}]}}',
      '{"nodes":[{"id":"constructor"},{"id":"prototype","group":"constructor"}],"edges":[{"from":"constructor","to":"prototype"}],"groups":[{"id":"toString"}]}',
    ];
    for (const t of texts) check(JSON.parse(t));
  });

  it('throwing getters and proxies', () => {
    const boom = {
      get label() {
        throw new Error('boom');
      },
    };
    const proxy = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('keys');
        },
      }
    );
    check({ nodes: [{ id: 'a' }, boom, proxy], edges: [proxy] });
    check({ nodes: proxy, edges: [] });
    check(proxy);
    const node = { id: 'a' };
    Object.defineProperty(node, 'label', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    const result = coerceDoc({ nodes: [node], edges: [] });
    expect(result.doc.nodes).toEqual([{ id: 'a' }]);
  });

  it('a 100,000-deep meta and shared objects stay fast', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100_000; i++) deep = { k: deep };
    let shared: unknown = 'leaf';
    for (let i = 0; i < 40; i++) shared = { a: shared, b: shared };
    const doc = {
      nodes: [
        { id: 'a', label: 'x'.repeat(1_000_000), meta: { deep, shared } },
      ],
      edges: [],
      meta: { deep },
    };
    // CPU time, the fastest of three runs (see schema/test-timing.ts).
    const ms = fastest(() => check(doc), { runs: 3, warmUp: false });
    expect(ms).toBeLessThan(3_000);
  });
});
