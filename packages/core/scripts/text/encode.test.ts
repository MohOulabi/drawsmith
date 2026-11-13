import { describe, expect, it } from 'vitest';
import {
  compressKerning,
  tableValues,
  toVlq,
} from '../../src/text/build/encode.ts';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { decodeTable, type MetricTable } from '../../src/text/format.ts';

function sample(): MetricTable {
  const n = 5;
  return {
    upem: 2048,
    ascender: 1900,
    descender: -500,
    lineGap: 0,
    cps: Uint32Array.from([0x20, 0x41, 0x42, 0x628, 0xf0000]),
    adv: Int32Array.from([576, 1413, 1300, 2034, 1200]),
    kind: Uint8Array.from([0, 1, 1, 4, 4]),
    kern: compressKerning(
      n,
      new Map([
        [1 * n + 2, -40],
        [2 * n + 1, -40],
        [0 * n + 1, 12],
      ])
    ),
    arabic: {
      joining: Uint8Array.from([0, 0, 0, 2, 1]),
      forms: Int32Array.from([
        576, 576, 576, 576, 1413, 1413, 1413, 1413, 1300, 1300, 1300, 1300,
        2034, 900, 700, 650, 1200, 1100, 1200, 1200,
      ]),
      pairs: compressKerning(
        2 * n,
        new Map([[(2 * 3 + 1) * 2 * n + 2 * 4, 70]])
      ),
      broken: compressKerning(2 * n, new Map()),
    },
  };
}

describe('the DSM2 encoding', () => {
  it('round-trips a table', () => {
    const t = sample();
    expect(decodeTable(toVlq(tableValues(t)))).toEqual(t);
  });

  it('round-trips large and negative values', () => {
    const t = sample();
    t.adv[1] = 1_000_000;
    t.ascender = -123_456;
    expect(decodeTable(toVlq(tableValues(t)))).toEqual(t);
  });

  it('writes text that needs no escaping in a string literal', () => {
    const s = toVlq(tableValues(sample()));
    expect(s).toMatch(/^[(-[\]-h]+$/);
    for (const face of DEFAULT_FACES)
      for (const data of face.tables) expect(data).not.toMatch(/['"\\]/);
  });

  it('re-encodes the shipped tables to the same text', () => {
    for (const face of DEFAULT_FACES)
      for (const data of face.tables)
        expect(toVlq(tableValues(decodeTable(data)))).toBe(data);
  });

  it('compresses identical rows and columns into classes', () => {
    const k = compressKerning(
      3,
      new Map([
        [0 * 3 + 2, -10],
        [1 * 3 + 2, -10],
      ])
    );
    expect(k.left[0]).toBe(k.left[1]);
    expect(k.left[2]).toBe(0);
    expect(k.matrix.length / k.nRight).toBe(2);
  });
});
