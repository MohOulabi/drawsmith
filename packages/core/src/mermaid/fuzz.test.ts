import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import { mulberry32, pick } from '../coerce/test-docs';
import { validateDoc } from '../schema';
import { fromMermaid } from './from-mermaid';

/** Pieces of Mermaid and of what surrounds it in a chat reply, so random
 *  joins of them land near real syntax as often as in garbage. */
const TOKENS = [
  'flowchart LR\n',
  'graph TD\n',
  'architecture-beta\n',
  'sequenceDiagram\n',
  '\n',
  '\n',
  ';',
  ' ',
  ' ',
  'A',
  'B',
  'x',
  'o',
  'end',
  'subgraph ',
  'direction LR',
  '-->',
  '---',
  '-.->',
  '==>',
  '~~~',
  '<-->',
  '--x',
  '--o',
  '-- ',
  ' -->',
  '-.',
  '.->',
  '|',
  '"',
  '`',
  '[',
  ']',
  '(',
  ')',
  '{',
  '}',
  '>',
  '/',
  '\\',
  '&',
  ':::',
  '@{',
  'shape: ',
  'label: ',
  ', ',
  'classDef ',
  'class ',
  'style ',
  'linkStyle ',
  'click ',
  'fill:#f00',
  'stroke:red',
  '%%',
  '%%{',
  '}%%',
  '#quot;',
  '#35;',
  '<br/>',
  '```mermaid\n',
  '```\n',
  '---\n',
  'e1@',
  'service ',
  'group ',
  ' in ',
  ':L',
  ' R:',
  'Here is the diagram:',
  '\u0000',
  '�',
  '\r',
  '😀',
  'ع',
];

function soup(rand: () => number, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) s += pick(rand, TOKENS);
  return s;
}

function bytes(rand: () => number, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++)
    s += String.fromCharCode(Math.floor(rand() * 0x3000));
  return s;
}

/** Why a result is not acceptable, or null. */
function problem(text: string, streaming: boolean): string | null {
  const r = fromMermaid(text, { streaming });
  if (!Array.isArray(r.warnings)) return 'no warnings';
  if (r.warnings.some(w => w.code === 'internal-error'))
    return r.warnings[0]?.message ?? 'internal error';
  if (r.status !== 'ok') return null;
  const c = coerceDoc(r.doc);
  if (c.notes.length) return `coerceDoc: ${JSON.stringify(c.notes[0])}`;
  if (JSON.stringify(c.doc) !== JSON.stringify(r.doc))
    return 'coerceDoc changed it';
  const v = validateDoc(r.doc);
  return v.ok ? null : `invalid: ${JSON.stringify(v.issues[0])}`;
}

describe('random input', { timeout: 60_000 }, () => {
  it('gives a valid document or a clean outcome for token soup', () => {
    const rand = mulberry32(1);
    const failures: string[] = [];
    let withNodes = 0;
    for (let i = 0; i < 3_000; i++) {
      const head = pick(rand, [
        'flowchart LR\n',
        'flowchart LR\n',
        'architecture-beta\n',
        '',
      ]);
      const text = head + soup(rand, 1 + Math.floor(rand() * 60));
      for (const streaming of [false, true]) {
        const p = problem(text, streaming);
        if (p) failures.push(`${JSON.stringify(text)}: ${p}`);
      }
      const r = fromMermaid(text);
      if (r.status === 'ok' && r.doc.nodes.length) withNodes++;
    }
    expect(failures.slice(0, 3)).toEqual([]);
    // The soup is close enough to Mermaid to reach the adapter often.
    expect(withNodes).toBeGreaterThan(200);
  });

  it('gives a valid document or a clean outcome for random characters', () => {
    const rand = mulberry32(2);
    const failures: string[] = [];
    for (let i = 0; i < 500; i++) {
      const head = pick(rand, ['', 'flowchart LR\n', 'architecture-beta\n']);
      const text = head + bytes(rand, Math.floor(rand() * 300));
      const p = problem(text, rand() < 0.5);
      if (p) failures.push(`${JSON.stringify(text)}: ${p}`);
    }
    expect(failures.slice(0, 3)).toEqual([]);
  });
});

/** Inputs built to find quadratic paths: each repeats a piece that opens
 *  something it never closes, or that makes a parser look far ahead. */
const ADVERSARIAL: [string, (n: number) => string][] = [
  [
    'link openers with no closer',
    n => `flowchart LR\nA ${'-- '.repeat(n / 3)}`,
  ],
  [
    'dotted openers with no closer',
    n => `flowchart LR\nA ${'-. '.repeat(n / 3)}`,
  ],
  ['brackets that never close', n => `flowchart LR\nA${'['.repeat(n)}`],
  [
    'round brackets that nest',
    n => `flowchart LR\nA${'('.repeat(n / 2)}${')'.repeat(n / 2)}`,
  ],
  ['triple parentheses', n => `flowchart LR\nA${'((('.repeat(n / 3)}`],
  [
    'an unclosed quote on every line',
    n => `flowchart LR\n${'A["x\n'.repeat(n / 6)}`,
  ],
  [
    'a chain on one line',
    n =>
      `flowchart LR\n${Array.from({ length: n / 8 }, (_, i) => `n${i}`).join('-->')}`,
  ],
  ['ampersands', n => `flowchart LR\n${'A & '.repeat(n / 4)}B`],
  ['pipes', n => `flowchart LR\nA -->${'|'.repeat(n)}`],
  ['entity look-alikes', n => `flowchart LR\nA[${'#a'.repeat(n / 2)}]`],
  ['an unclosed @{', n => `flowchart LR\nA@{ ${'shape: x, '.repeat(n / 10)}`],
  ['nested subgraphs', n => `flowchart LR\n${'subgraph s\n'.repeat(n / 11)}`],
  [
    'prose lines',
    n => `flowchart LR\n${'this is a sentence\n'.repeat(n / 19)}`,
  ],
  ['a long label', n => `flowchart LR\nA["${'word '.repeat(n / 5)}"]`],
  ['Markdown markers', n => `flowchart LR\nA["\`${'*_'.repeat(n / 2)}\`"]`],
  [
    'an unclosed directive',
    n => `${'%%{init '.repeat(n / 8)}\nflowchart LR\nA`,
  ],
  [
    'architecture garbage',
    n => `architecture-beta\n${'service a(b)[c] in '.repeat(n / 19)}`,
  ],
];

/** The high-resolution clock; core compiles without DOM or Node types. */
const clock = (globalThis as unknown as { performance: { now(): number } })
  .performance;

function time(text: string): number {
  // The fastest of five runs: the others mostly measure the machine.
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 5; i++) {
    const t0 = clock.now();
    fromMermaid(text);
    best = Math.min(best, clock.now() - t0);
  }
  return best;
}

describe('adversarial input', { timeout: 60_000 }, () => {
  it.each(ADVERSARIAL)('%s: no throw, and linear time', (_, make) => {
    const small = make(40_000);
    const large = make(160_000);
    expect(problem(small, false)).toBeNull();
    expect(problem(large, true)).toBeNull();
    const a = time(small);
    const b = time(large);
    // Four times the input may cost about four times the time; a quadratic
    // path would cost sixteen. Tiny times are too noisy to compare.
    expect(b, `${a.toFixed(2)} ms, then ${b.toFixed(2)} ms`).toBeLessThan(
      Math.max(100, a * 10)
    );
    expect(b).toBeLessThan(2_000);
  });
});
