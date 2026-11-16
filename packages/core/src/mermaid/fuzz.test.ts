import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import { mulberry32, pick } from '../coerce/test-docs';
import { validateDoc } from '../schema';
import { fastestOf } from '../schema/test-timing';
import { fromMermaid } from './from-mermaid';
import { noteOrderProblem } from './test-helpers';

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
  'participant ',
  'actor ',
  ' as ',
  'create ',
  'destroy ',
  'activate ',
  'deactivate ',
  '->>',
  '-->>',
  '-)',
  '-x',
  '<<->>',
  '+',
  ': ',
  'Note over ',
  'Note left of ',
  'Note right of ',
  'alt ',
  'else ',
  'loop ',
  'par ',
  'and ',
  'critical ',
  'option ',
  'rect rgb(1,2,3)',
  'box Aqua ',
  'autonumber',
  'link A: x @ https://e.com',
  'classDiagram\n',
  'erDiagram\n',
  'stateDiagram-v2\n',
  '<|--',
  '..|>',
  '*--',
  'o--',
  '()--',
  '"1"',
  '~T~',
  'namespace ',
  '<<interface>>',
  'note for ',
  'cssClass ',
  '||--o{',
  '}|..|{',
  'one or more',
  ' to ',
  ' PK',
  '[*]',
  'state ',
  '<<choice>>',
  '<<fork>>',
  '--\n',
  'note left of ',
  'end note',
  'mindmap\n',
  'timeline\n',
  'kanban\n',
  '@{ ticket: ',
  'priority: ',
  'section ',
  'title ',
  ' : ',
  '<br>',
  '::icon(fa fa-book)',
  ':::urgent',
  '))',
  '((',
  '{{',
  '}}',
  ')',
  '\t',
  '    ',
  '["`',
  '`"]',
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
  const order = noteOrderProblem(r.doc);
  if (order) return order;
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
        'sequenceDiagram\n',
        'sequenceDiagram\n',
        'architecture-beta\n',
        'classDiagram\n',
        'erDiagram\n',
        'stateDiagram-v2\n',
        'mindmap\n',
        'timeline\n',
        'kanban\n',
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
      const head = pick(rand, [
        '',
        'flowchart LR\n',
        'sequenceDiagram\n',
        'architecture-beta\n',
        'classDiagram\n',
        'erDiagram\n',
        'stateDiagram-v2\n',
        'mindmap\n',
        'timeline\n',
        'kanban\n',
      ]);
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
    'sequence arrows with no text',
    n => `sequenceDiagram\n${'A->>B '.repeat(n / 6)}`,
  ],
  [
    'sequence dashes in one id',
    n => `sequenceDiagram\n${'a-'.repeat(n / 2)}>>B: x`,
  ],
  [
    'a long sequence of messages',
    n => `sequenceDiagram\n${'A->>+B: x\nB-->>-A: y\n'.repeat(n / 22)}`,
  ],
  [
    'nested fragments',
    n => `sequenceDiagram\n${'alt x\n'.repeat(n / 6)}A->>B: m\nNote over A: n`,
  ],
  [
    'notes with no colon',
    n => `sequenceDiagram\nNote over ${'A,'.repeat(n / 2)}`,
  ],
  [
    'participant aliases',
    n => `sequenceDiagram\nparticipant A ${'as '.repeat(n / 3)}`,
  ],
  [
    'class bodies never closed',
    n => `classDiagram\n${'class A {\n'.repeat(n / 10)}`,
  ],
  ['class tildes', n => `classDiagram\nA${'~'.repeat(n)} --> B`],
  ['class quotes', n => `classDiagram\n${'A "1 --> B\n'.repeat(n / 11)}`],
  ['class backticks', n => `classDiagram\n${'class `A\n'.repeat(n / 9)}`],
  ['class relation markers', n => `classDiagram\nA ${'<|'.repeat(n / 2)}-- B`],
  [
    'nested namespaces',
    n => `classDiagram\n${'namespace N {\n'.repeat(n / 14)}`,
  ],
  [
    'many classes with members',
    n => `classDiagram\n${'A : +int x\nA --> B\n'.repeat(n / 19)}`,
  ],
  ['ER cardinality runs', n => `erDiagram\nA ${'||--o{ '.repeat(n / 7)}`],
  ['ER blocks never closed', n => `erDiagram\n${'A {\n'.repeat(n / 4)}`],
  [
    'ER unclosed comments',
    n => `erDiagram\nA {\n${'int id PK "x\n'.repeat(n / 14)}`,
  ],
  [
    'ER relationships',
    n => `erDiagram\n${'A ||--o{ B : has\n'.repeat(n / 17)}`,
  ],
  [
    'state arrows on one line',
    n => `stateDiagram-v2\nA ${'--> '.repeat(n / 4)}`,
  ],
  [
    'nested composite states',
    n => `stateDiagram-v2\n${'state a {\n'.repeat(n / 10)}`,
  ],
  [
    'a note never closed',
    n => `stateDiagram-v2\nnote left of A\n${'text\n'.repeat(n / 5)}`,
  ],
  [
    'unclosed state descriptions',
    n => `stateDiagram-v2\n${'state "x\n'.repeat(n / 9)}`,
  ],
  [
    'concurrent regions',
    n => `stateDiagram-v2\nstate A {\n${'[*] --> x\n--\n'.repeat(n / 13)}`,
  ],
  [
    'mind map labels never closed',
    n => `mindmap\nroot\n${'  a["`x\n'.repeat(n / 10)}`,
  ],
  [
    'mind map indentation in and out',
    n => `mindmap\nroot\n${'        a\n  b\n\t\tc\n'.repeat(n / 18)}`,
  ],
  ['mind map openers', n => `mindmap\nroot\n  a${'(['.repeat(n / 2)}`],
  [
    'mind map icons',
    n => `mindmap\nroot\n${'::icon(fa fa-x\n:::c d\n'.repeat(n / 22)}`,
  ],
  ['timeline colons', n => `timeline\n${'a : : b :: c :\n'.repeat(n / 14)}`],
  [
    'timeline sections and continuations',
    n => `timeline\n${'section s\n  : x\n  1 : a : b\n'.repeat(n / 30)}`,
  ],
  ['journey colons', n => `journey\n${'a: : b: c: d\n'.repeat(n / 12)}`],
  [
    'journey sections and tasks',
    n => `journey\n${'section s\n  t: 5: x, y,\n  : 3\n'.repeat(n / 30)}`,
  ],
  [
    'architecture garbage',
    n => `architecture-beta\n${'service a(b)[c] in '.repeat(n / 19)}`,
  ],
  [
    'kanban metadata blocks never closed',
    n => `kanban\n  c[x]\n${'    a[b]@{ ticket: 1,\n'.repeat(n / 24)}`,
  ],
  [
    'kanban cards on one line',
    n => `kanban\n  c[x]\n    ${'a[b]@{ '.repeat(n / 7)}`,
  ],
  [
    'requirement blocks never closed',
    n => `requirementDiagram\n${'requirement a {\n  id: 1\n'.repeat(n / 24)}`,
  ],
  [
    'requirement names never closed',
    n => `requirementDiagram\nelement "x ${'- traces -> '.repeat(n / 12)}`,
  ],
  [
    'requirement relations on one line',
    n => `requirementDiagram\na ${'- traces -> b <- '.repeat(n / 18)}`,
  ],
];

describe('adversarial input', { timeout: 60_000 }, () => {
  it.each(ADVERSARIAL)('%s: no throw, and linear time', (_, make) => {
    const small = make(40_000);
    const large = make(160_000);
    expect(problem(small, false)).toBeNull();
    expect(problem(large, true)).toBeNull();
    // Four times the input costs four to six times the time (the larger
    // inputs churn more memory); a quadratic path would cost sixteen.
    // Below 25 ms the two are too close to the timer to compare.
    const bar = (time: number): number => Math.max(25, time * 10);
    // This thread's CPU time, the fastest of up to seven runs of each, the
    // two sizes taking turns so that a busy spell slows both alike. A busy
    // spell can still land on the larger runs only, and it only ever adds
    // time, so a pair over the bar is measured again, up to three times,
    // and the pair furthest under it is kept: a quadratic path is over it
    // every time.
    let a = 0;
    let b = Number.POSITIVE_INFINITY;
    for (let attempt = 0; attempt < 3 && !(b < bar(a)); attempt++) {
      const [x, y] = fastestOf(
        [() => fromMermaid(small), () => fromMermaid(large)],
        { runs: 7, cap: 3_000, warmUp: attempt === 0 }
      ) as [number, number];
      if (y - bar(x) < b - bar(a)) [a, b] = [x, y];
    }
    expect(b, `${a.toFixed(2)} ms, then ${b.toFixed(2)} ms`).toBeLessThan(
      bar(a)
    );
    expect(b).toBeLessThan(2_000);
  });
});
