import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import { mulberry32, pick } from '../coerce/test-docs';
import { noteOrderProblem } from '../mermaid/test-helpers';
import { validateDoc } from '../schema';
import { fastestOf } from '../schema/test-timing';
import { fromPlantUML } from './from-plantuml';
import { PLANTUML_WARNING_CODES } from './warnings';

/** Pieces of PlantUML and of what surrounds it in a chat reply, so random
 *  joins of them land near real syntax as often as in garbage. */
const TOKENS = [
  '@startuml\n',
  '@enduml\n',
  '@startmindmap\n',
  '@startwbs\n',
  '\n',
  '\n',
  ' ',
  ' ',
  'A',
  'B',
  'x',
  'o',
  '"Long name"',
  ' as ',
  'participant ',
  'actor ',
  'database ',
  'queue ',
  '->',
  '-->',
  '->>',
  '<-',
  '<->',
  '->x',
  '-[#red]>',
  '-\\',
  ' ++',
  ' --',
  ' **',
  ' !!',
  ': ',
  ':',
  ';',
  'activate ',
  'deactivate ',
  'destroy ',
  'create ',
  'return ',
  'alt ',
  'else ',
  'end',
  'end box',
  'group ',
  'loop ',
  'par',
  'box "x" #pink',
  'note left of ',
  'note over ',
  'note right',
  'end note',
  'ref over ',
  'autonumber',
  '== d ==',
  '...',
  '|||',
  '[->',
  '->]',
  '?->',
  'title ',
  'legend',
  'endlegend',
  'skinparam ',
  'backgroundColor ',
  '#LightBlue',
  '#zz',
  '{',
  '}',
  '[',
  ']',
  '(',
  ')',
  '<<',
  '>>',
  '**',
  '//',
  '<b>',
  '\\n',
  "'",
  "/'",
  "'/",
  '!include x\n',
  '!define A B\n',
  '!procedure $p()\n',
  '!endprocedure\n',
  '\t',
  '\u0000',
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

const KNOWN = new Set<string>(PLANTUML_WARNING_CODES);

/** Why a result is not acceptable, or null. */
function problem(text: string): string | null {
  const r = fromPlantUML(text);
  if (!Array.isArray(r.warnings)) return 'no warnings';
  if (r.warnings.some(w => w.code === 'internal-error'))
    return r.warnings[0]?.message ?? 'internal error';
  const unknown = r.warnings.find(w => !KNOWN.has(w.code));
  if (unknown) return `unknown code ${unknown.code}`;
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

const HEADS = [
  '@startuml\n',
  '@startuml\n',
  '@startmindmap\n',
  '@startwbs\n',
  '',
];

describe('random input', { timeout: 60_000 }, () => {
  it('gives a valid document or a clean outcome for token soup', () => {
    const rand = mulberry32(7);
    const failures: string[] = [];
    let withNodes = 0;
    for (let i = 0; i < 3_000; i++) {
      const text = pick(rand, HEADS) + soup(rand, 1 + Math.floor(rand() * 60));
      const p = problem(text);
      if (p) failures.push(`${JSON.stringify(text)}: ${p}`);
      const r = fromPlantUML(text);
      if (r.status === 'ok' && r.doc.nodes.length) withNodes++;
    }
    expect(failures.slice(0, 3)).toEqual([]);
    // The soup is close enough to PlantUML to reach the readers often.
    expect(withNodes).toBeGreaterThan(200);
  });

  it('gives a valid document or a clean outcome for random characters', () => {
    const rand = mulberry32(8);
    const failures: string[] = [];
    for (let i = 0; i < 500; i++) {
      const text = pick(rand, HEADS) + bytes(rand, Math.floor(rand() * 300));
      const p = problem(text);
      if (p) failures.push(`${JSON.stringify(text)}: ${p}`);
    }
    expect(failures.slice(0, 3)).toEqual([]);
  });
});

/** Inputs built to find quadratic paths. */
const ADVERSARIAL: [string, (n: number) => string][] = [
  [
    'many messages',
    n => `@startuml\n${'A -> B ++ : x\nB --> A -- : y\n'.repeat(n / 30)}`,
  ],
  ['arrows on one line', n => `@startuml\nA ${'-> '.repeat(n / 3)}B`],
  ['dashes in one name', n => `@startuml\n${'a-'.repeat(n / 2)}> B : x`],
  ['nested groups', n => `@startuml\n${'alt x\n'.repeat(n / 6)}A -> B : m`],
  [
    'notes never closed',
    n => `@startuml\nnote over A\n${'text\n'.repeat(n / 5)}`,
  ],
  [
    'a block comment never closed',
    n => `@startuml\n/' ${'x \n'.repeat(n / 3)}`,
  ],
  [
    'returns with no call',
    n => `@startuml\nA -> B\n${'return x\n'.repeat(n / 9)}`,
  ],
  ['prose lines', n => `@startuml\n${'this is a sentence\n'.repeat(n / 19)}`],
  ['a long label', n => `@startuml\nA -> B : ${'**word** '.repeat(n / 9)}`],
  ['italic markers', n => `@startuml\nA -> B : ${'//'.repeat(n / 2)}`],
  [
    'preprocessor lines',
    n => `@startuml\n${'!define A B\n'.repeat(n / 12)}A -> B`,
  ],
  [
    'skinparam blocks never closed',
    n => `@startuml\n${'skinparam x {\n'.repeat(n / 14)}`,
  ],
  [
    'participants',
    n => `@startuml\n${'participant "a" as b #red\n'.repeat(n / 26)}`,
  ],
];

describe('adversarial input', { timeout: 60_000 }, () => {
  it.each(ADVERSARIAL)('%s: no throw, and linear time', (_, make) => {
    const small = make(40_000);
    const large = make(160_000);
    expect(problem(small)).toBeNull();
    expect(problem(large)).toBeNull();
    // Four times the input costs four to six times the time; a quadratic
    // path would cost sixteen. Below 25 ms the two are too close to the
    // timer to compare. A pair over the bar is measured again, up to
    // three times, as the Mermaid reader's test does.
    const bar = (time: number): number => Math.max(25, time * 10);
    let a = 0;
    let b = Number.POSITIVE_INFINITY;
    for (let attempt = 0; attempt < 3 && !(b < bar(a)); attempt++) {
      const [x, y] = fastestOf(
        [() => fromPlantUML(small), () => fromPlantUML(large)],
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
