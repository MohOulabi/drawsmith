import { describe, expect, it } from 'vitest';
import { validateDoc } from '../schema';
import { fastestOf } from '../schema/test-timing';
import { validateFile } from '../schema/validate-file';
import { fromDrawio, fromDrawioFile } from '.';
import { startDrawio } from './start';
import { compressFile, DRAWIO_FIXTURES, fixture } from './test-helpers';

/** A small seeded generator, so a failure can be replayed. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = [
  '<mxfile>',
  '</mxfile>',
  '<diagram name="p">',
  '</diagram>',
  '<mxGraphModel>',
  '</mxGraphModel>',
  '<root>',
  '</root>',
  '<mxCell id="0"/>',
  '<mxCell id="1" parent="0"/>',
  '<mxCell id="a" vertex="1" parent="1">',
  '<mxCell id="b" vertex="1" parent="a" style="swimlane;childLayout=stackLayout">',
  '<mxCell id="e" edge="1" source="a" target="b" parent="1" style="exitX=0;exitY=0.5;endArrow=ERmany">',
  '<mxCell id="l" vertex="1" parent="e" value="x">',
  '</mxCell>',
  '<mxGeometry x="10" y="-5" width="40" height="20" as="geometry">',
  '<mxGeometry relative="1" as="geometry"/>',
  '</mxGeometry>',
  '<mxPoint x="1" y="2" as="sourcePoint"/>',
  '<Array as="points"><mxPoint x="3" y="4"/></Array>',
  '<object id="o" label="&lt;b&gt;hi&lt;/b&gt;"><mxCell vertex="1" parent="1" style="html=1"/></object>',
  'value="&#10;&amp;&#xZZ;"',
  '<!-- c -->',
  '<![CDATA[ x ]]>',
  '<?xml version="1.0"?>',
  '<!DOCTYPE x [ <!ENTITY a "b"> ]>',
  '<',
  '>',
  '/>',
  '"',
  "'",
  '&',
  '=',
  ' ',
  '\n',
  'text',
];

function randomXml(next: () => number, length: number): string {
  let out = '';
  while (out.length < length) out += PIECES[Math.floor(next() * PIECES.length)];
  return out;
}

/** Reads text one page and whole, failing the test on a throw, an
 *  invalid document or an invalid file. */
async function check(text: string): Promise<void> {
  const result = await fromDrawio(text);
  if (result.status === 'ok')
    expect(validateDoc(result.doc).ok, text.slice(0, 200)).toBe(true);
  const whole = await fromDrawioFile(text);
  expect(whole.status, text.slice(0, 200)).toBe(result.status);
  if (whole.status === 'ok')
    expect(validateFile(whole.file).ok, text.slice(0, 200)).toBe(true);
}

describe('any input', { timeout: 60_000 }, () => {
  it('random XML never throws and gives valid documents', async () => {
    const next = random(7);
    for (let i = 0; i < 400; i++)
      await check(randomXml(next, 20 + Math.floor(next() * 600)));
  });

  it('every prefix of every fixture never throws and gives a valid document', () => {
    for (const name of [...DRAWIO_FIXTURES, 'wrong-root.xml', 'library.xml']) {
      const text = fixture(name);
      for (let end = 0; end <= text.length; end += 7) {
        const started = startDrawio(text.slice(0, end));
        if ('done' in started && started.done.status === 'ok')
          expect(validateDoc(started.done.doc).ok).toBe(true);
      }
    }
  });

  it('truncated and damaged compressed pages never throw', async () => {
    const text = await compressFile(fixture('flowchart.drawio'));
    for (let end = 0; end <= text.length; end += 23)
      await check(text.slice(0, end));
    const flipped = text.replace(
      /(<diagram[^>]*>)(.{40})(.)/,
      (_, a, b, c) => `${a}${b}${c === 'A' ? 'B' : 'A'}`
    );
    await check(flipped);
  });
});

/** Inputs built to find a path that is not linear, by size. */
const ADVERSARIAL: [string, (n: number) => string][] = [
  ['deep nesting', n => '<a>'.repeat(n / 3)],
  ['unmatched closing tags', n => `<mxfile>${'</b>'.repeat(n / 4)}`],
  ['open tags never closed', n => `<mxfile>${'<x y="1" '.repeat(n / 9)}`],
  ['one huge attribute', n => `<mxfile a="${'x'.repeat(n)}"/>`],
  ['many entities', n => `<mxfile a="${'&amp;&#10;'.repeat(n / 10)}"/>`],
  [
    'a long chain of parents',
    n => {
      const cells: string[] = [];
      for (let i = 0; i < n / 100; i++)
        cells.push(
          `<mxCell id="c${i}" vertex="1" parent="${i === 0 ? '1' : `c${i - 1}`}"><mxGeometry x="1" y="1" width="9" height="9" as="geometry"/></mxCell>`
        );
      return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel>`;
    },
  ],
  [
    'many loose line ends on one border',
    n => {
      const cells: string[] = [
        '<mxCell id="a" vertex="1" parent="1"><mxGeometry x="0" y="0" width="100" height="100" as="geometry"/></mxCell>',
      ];
      for (let i = 0; i < n / 150; i++)
        cells.push(
          `<mxCell id="e${i}" edge="1" parent="1" target="a"><mxGeometry relative="1" as="geometry"><mxPoint x="${i % 100}" y="9000" as="sourcePoint"/></mxGeometry></mxCell>`
        );
      return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel>`;
    },
  ],
  [
    'a box of many rows',
    n => {
      const rows: string[] = [];
      for (let i = 0; i < n / 110; i++)
        rows.push(
          `<mxCell id="r${i}" value="row" vertex="1" parent="b"><mxGeometry y="${i}" width="9" height="9" as="geometry"/></mxCell>`
        );
      return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="b" style="swimlane;childLayout=stackLayout" vertex="1" parent="1"><mxGeometry width="9" height="9" as="geometry"/></mxCell>${rows.join('')}</root></mxGraphModel>`;
    },
  ],
  [
    'an HTML label of stray brackets',
    n =>
      `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" style="html=1" value="${'&lt;b&gt;x&lt;'.repeat(n / 14)}" vertex="1" parent="1"/></root></mxGraphModel>`,
  ],
  [
    'a long style',
    n =>
      `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" style="${'a=1;'.repeat(n / 4)}" vertex="1" parent="1"/></root></mxGraphModel>`,
  ],
];

describe('adversarial input', { timeout: 60_000 }, () => {
  it.each(ADVERSARIAL)('%s: no throw, and linear time', (_, make) => {
    const small = make(40_000);
    const large = make(160_000);
    const read = (text: string) => () => startDrawio(text);
    expect(() => read(large)()).not.toThrow();
    // Four times the input costs four to six times the time; a quadratic
    // path would cost sixteen. Below 25 ms the two are too close to the
    // timer to compare. A pair over the bar is measured again, up to three
    // times, and the pair furthest under it is kept.
    const bar = (time: number): number => Math.max(25, time * 10);
    let a = 0;
    let b = Number.POSITIVE_INFINITY;
    for (let attempt = 0; attempt < 3 && !(b < bar(a)); attempt++) {
      const [x, y] = fastestOf([read(small), read(large)], {
        runs: 7,
        cap: 3_000,
        warmUp: attempt === 0,
      }) as [number, number];
      if (y - bar(x) < b - bar(a)) [a, b] = [x, y];
    }
    expect(b, `${a.toFixed(2)} ms, then ${b.toFixed(2)} ms`).toBeLessThan(
      bar(a)
    );
    expect(b).toBeLessThan(2_000);
  });
});
