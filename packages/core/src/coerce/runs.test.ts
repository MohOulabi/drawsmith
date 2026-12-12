import { describe, expect, it } from 'vitest';

import { LIMITS } from '../model/constants';
import { normalRuns, refitRuns, runsCover, runsText } from '../model/runs';
import type { DiagramDoc, TextRun } from '../model/types';
import { applyOps } from '../ops/apply';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';
import { mulberry32, pick } from './test-docs';
import { asReader } from './test-reader';

function node(fields: Record<string, unknown>): Record<string, unknown> {
  return coerceDoc({ nodes: [{ id: 'a', ...fields }], edges: [] }).doc
    .nodes[0] as unknown as Record<string, unknown>;
}

function codes(input: unknown): string[] {
  return coerceDoc(input).notes.map(n => n.code);
}

describe('a label and its runs', () => {
  it('reads runs without a label as giving it, with no note', () => {
    const input = {
      version: 1,
      nodes: [
        {
          id: 'a',
          labelRuns: [{ text: 'Orders', fontWeight: 700 }, { text: ' API' }],
        },
      ],
      edges: [],
    };
    const { doc, notes } = coerceDoc(input);
    expect(notes).toEqual([]);
    expect(doc.nodes[0]?.label).toBe('Orders API');
    expect(validateDoc(doc).ok).toBe(true);
  });

  it('fits runs to a label that changed, by what the two share', () => {
    const n = node({
      label: 'Orders API v3',
      labelRuns: [{ text: 'Orders', fontWeight: 700 }, { text: ' API v2' }],
    });
    expect(n.labelRuns).toEqual([
      { text: 'Orders', fontWeight: 700 },
      { text: ' API v3' },
    ]);
  });

  it('drops runs that share nothing with the label', () => {
    const input = {
      nodes: [
        {
          id: 'a',
          label: 'Billing',
          labelRuns: [{ text: 'Or', fontWeight: 700 }, { text: 'ders' }],
        },
      ],
      edges: [],
    };
    expect(coerceDoc(input).doc.nodes[0]?.labelRuns).toBeUndefined();
    expect(codes(input)).toContain('refitted-runs');
  });

  it('reads bold as a weight, and colour as the text colour', () => {
    const n = node({
      label: 'ab',
      labelRuns: [{ text: 'a', bold: true, color: 'rose' }, { text: 'b' }],
    });
    expect(n.labelRuns).toEqual([
      { text: 'a', fontWeight: 700, textColor: 'rose' },
      { text: 'b' },
    ]);
  });

  it('joins neighbours that look the same and leaves out empty runs', () => {
    const n = node({
      label: 'abc',
      labelRuns: [
        { text: 'a', italic: true },
        { text: '' },
        { text: 'b', italic: true },
        { text: 'c' },
      ],
    });
    expect(n.labelRuns).toEqual([{ text: 'ab', italic: true }, { text: 'c' }]);
  });

  it('never starts a run on a mark, a joiner or half a pair', () => {
    const runs: TextRun[] = [
      { text: 'e', fontWeight: 700 },
      { text: '́x' },
      { text: 'ل', italic: true },
      { text: '‍ا' },
    ];
    const out = normalRuns(runs);
    expect(out.map(r => r.text)).toEqual(['é', 'x', 'ل‍', 'ا']);
  });

  it('says a look over the whole label in style, for nodes and groups', () => {
    const n = node({
      label: 'Orders',
      style: { color: 'sky' },
      labelRuns: [{ text: 'Orders', fontWeight: 700, fontScale: 2 }],
    });
    expect(n.style).toEqual({ color: 'sky', fontWeight: 700 });
    expect(n.labelRuns).toEqual([{ text: 'Orders', fontScale: 2 }]);
    const e = coerceDoc({
      nodes: [{ id: 'a' }],
      edges: [
        {
          id: 'e',
          from: 'a',
          to: 'a',
          toLabel: '1',
          toLabelRuns: [{ text: '1', fontWeight: 700 }],
        },
      ],
    }).doc.edges[0];
    expect(e?.toLabelRuns).toEqual([{ text: '1', fontWeight: 700 }]);
  });

  it('drops runs that look like their element', () => {
    const n = node({ label: 'ab', labelRuns: [{ text: 'a' }, { text: 'b' }] });
    expect(n.labelRuns).toBeUndefined();
  });

  it('drops a link a page may not open, and keeps the rest of the run', () => {
    const n = node({
      label: 'ab',
      labelRuns: [
        { text: 'a', link: 'javascript:alert(1)', underline: true },
        { text: 'b' },
      ],
    });
    expect(n.labelRuns).toEqual([
      { text: 'a', underline: true },
      { text: 'b' },
    ]);
  });

  it('cuts the runs where a long label is cut', () => {
    const long = 'x'.repeat(LIMITS.textLength + 5);
    const n = node({
      label: long,
      labelRuns: [{ text: 'xx', italic: true }, { text: long.slice(2) }],
    });
    expect(runsText(n.labelRuns as TextRun[])).toBe(n.label);
  });

  it('drops more runs than a label may have', () => {
    const labelRuns = Array.from({ length: LIMITS.textRuns + 1 }, (_, i) => ({
      text: 'x',
      ...(i % 2 ? { italic: true } : {}),
    }));
    const n = node({ labelRuns });
    expect(n.labelRuns).toBeUndefined();
    expect(n.label).toBe('x'.repeat(LIMITS.textRuns + 1));
  });

  it('keeps a list whose run an older release does not know whole, and gives it back', () => {
    const doc = {
      version: 1,
      nodes: [
        {
          id: 'a',
          label: 'ab',
          labelRuns: [
            { text: 'a', fontScale: 2 },
            { text: 'b', italic: true },
          ],
        },
      ],
      edges: [],
    };
    const older = asReader({ forget: ['run.fontScale'] }, () =>
      coerceDoc(doc)
    ).doc;
    // The older release draws what it knows and keeps the list as written.
    expect(older.nodes[0]?.labelRuns).toEqual([
      { text: 'a' },
      { text: 'b', italic: true },
    ]);
    const back = coerceDoc(older);
    expect(back.doc).toEqual(doc);
    expect(back.notes.map(n => n.code)).toEqual(['lifted-kept-value']);
  });

  /** A release from before runs had a size. */
  const OLDER = { forget: ['run.fontScale'] };

  it.each([
    [
      'a run that looks like its element',
      { fromLabel: 'ab', fromLabelRuns: [{ text: 'ab', fontScale: 2 }] },
      undefined,
    ],
    [
      'neighbours that look the same',
      {
        label: 'ab',
        labelRuns: [
          { text: 'a', fontWeight: 700 },
          { text: 'b', fontWeight: 700, fontScale: 2 },
        ],
      },
      [{ text: 'ab', fontWeight: 700 }],
    ],
  ])(
    'keeps a list with %s whole, gives a valid document and puts it back',
    (_, fields, drawn) => {
      const written = {
        version: 1,
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ id: 'e', from: 'a', to: 'b', ...fields }],
      };
      const runsField = Object.keys(fields).find(k =>
        k.endsWith('Runs')
      ) as keyof typeof fields;
      const older = asReader(OLDER, () => coerceDoc(written));
      const valid = validateDoc(older.doc);
      expect(valid.ok ? [] : valid.issues).toEqual([]);
      const edge = older.doc.edges[0] as unknown as Record<string, unknown>;
      // The document's own copy is in its one form, the kept one as written.
      expect(edge[runsField]).toEqual(drawn);
      expect(edge.meta).toEqual({
        $drawsmith: { [runsField]: fields[runsField] },
      });
      expect(asReader(OLDER, () => coerceDoc(older.doc)).notes).toEqual([]);
      const back = coerceDoc(older.doc);
      expect(back.doc).toEqual(written);
      expect(back.notes.map(n => n.code)).toEqual(['lifted-kept-value']);
    }
  );

  it('reads kept runs character by character, whatever their form', () => {
    const kept = [
      { text: 'e', italic: true },
      { text: '\u0301', italic: true, fontScale: 2 },
      { text: 'x' },
    ];
    expect(
      runsCover(
        kept,
        [{ text: 'e\u0301', italic: true }, { text: 'x' }],
        'e\u0301x'
      )
    ).toBe(true);
    expect(runsCover(kept, undefined, 'e\u0301x')).toBe(true);
    expect(
      runsCover(kept, [{ text: 'e\u0301x', italic: true }], 'e\u0301x')
    ).toBe(false);
    expect(runsCover(kept, undefined, 'ex')).toBe(false);
  });

  it('does not put back kept runs the label no longer spells, or runs removed since', () => {
    const written = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        {
          id: 'e',
          from: 'a',
          to: 'b',
          label: 'ab',
          labelRuns: [
            { text: 'a', italic: true },
            { text: 'b', fontScale: 2 },
          ],
        },
      ],
    };
    const older = asReader(OLDER, () => coerceDoc(written)).doc;
    const later = (ops: unknown[]) => {
      const r = asReader(OLDER, () => applyOps(older, ops as never));
      if (!r.ok) throw new Error('refused');
      return coerceDoc(JSON.parse(JSON.stringify(r.doc)));
    };
    const relabelled = later([
      { op: 'update', id: 'e', set: { label: 'abc' } },
    ]);
    expect(relabelled.doc.edges[0]?.labelRuns).toEqual([
      { text: 'a', italic: true },
      { text: 'bc' },
    ]);
    expect(relabelled.notes.map(n => n.code)).toEqual(['dropped-kept-value']);
    // Runs removed by an update take the copy kept beside them.
    const back = later([{ op: 'update', id: 'e', unset: ['labelRuns'] }]);
    expect(back.doc.edges[0]).toEqual({
      id: 'e',
      from: 'a',
      to: 'b',
      label: 'ab',
    });
    expect(back.notes).toEqual([]);
  });
});

describe('runs through the ops', () => {
  const base: DiagramDoc = {
    version: 1,
    nodes: [
      {
        id: 'a',
        label: 'Orders API',
        labelRuns: [{ text: 'Orders', fontWeight: 700 }, { text: ' API' }],
      },
    ],
    edges: [
      {
        id: 'e',
        from: 'a',
        to: 'a',
        label: 'Orders',
        labelRuns: [{ text: 'Orders', fontWeight: 700 }],
      },
    ],
  };

  function update(set: Record<string, unknown>, unset?: string[], id = 'a') {
    const result = applyOps(base, [
      { op: 'update', id, set, ...(unset ? { unset } : {}) },
    ]);
    if (!result.ok) throw new Error(JSON.stringify(result.issue));
    return result.doc;
  }

  it('keeps the looks on what is left when the label alone changes', () => {
    expect(update({ label: 'Orders service' }).nodes[0]?.labelRuns).toEqual([
      { text: 'Orders', fontWeight: 700 },
      { text: ' service' },
    ]);
  });

  it('gives new text at the very start the look after it', () => {
    expect(update({ label: 'New Orders API' }).nodes[0]?.labelRuns).toEqual([
      { text: 'New Orders', fontWeight: 700 },
      { text: ' API' },
    ]);
  });

  it('keeps a lone look over a renamed label', () => {
    expect(
      update({ label: 'Billing' }, undefined, 'e').edges[0]?.labelRuns
    ).toEqual([{ text: 'Billing', fontWeight: 700 }]);
  });

  it('writes the label from runs set alone', () => {
    const doc = update({
      labelRuns: [{ text: 'Pay' }, { text: 'ments', italic: true }],
    });
    expect(doc.nodes[0]?.label).toBe('Payments');
  });

  it('lets a label set beside runs win', () => {
    const doc = update({
      label: 'Pay now',
      labelRuns: [{ text: 'Pay' }, { text: 'ments', italic: true }],
    });
    expect(doc.nodes[0]?.label).toBe('Pay now');
    expect(runsText(doc.nodes[0]?.labelRuns ?? [])).toBe('Pay now');
  });

  it('clears the runs with the label', () => {
    const doc = update({}, ['label']);
    expect(doc.nodes[0]?.label).toBeUndefined();
    expect(doc.nodes[0]?.labelRuns).toBeUndefined();
  });
});

describe('fitting runs, for any change of text', () => {
  const LOOKS: TextRun[] = [
    { text: '', fontWeight: 700 },
    { text: '', italic: true },
    { text: '' },
  ];
  const PIECES = ['a', 'ب', 'ل', 'ا', '😀', ' ', '\n', 'é', 'x'];

  it('always spells the new text, in the one form', () => {
    const rand = mulberry32(7);
    for (let k = 0; k < 2_000; k++) {
      const runs: TextRun[] = [];
      for (let i = 0; i < 1 + Math.floor(rand() * 4); i++) {
        let text = '';
        for (let j = 0; j < 1 + Math.floor(rand() * 4); j++)
          text += pick(rand, PIECES);
        runs.push({ ...pick(rand, LOOKS), text });
      }
      const normal = normalRuns(runs);
      expect(runsText(normal)).toBe(runsText(runs));
      let next = '';
      for (let j = 0; j < Math.floor(rand() * 8); j++)
        next += pick(rand, PIECES);
      const fitted = refitRuns(normal, next);
      if (!fitted) continue;
      expect(runsText(fitted)).toBe(next);
      expect(normalRuns(fitted)).toEqual(fitted);
      for (const r of fitted) {
        const c = r.text.charCodeAt(0);
        expect(c >= 0xdc00 && c <= 0xdfff).toBe(false);
      }
    }
  });
});
