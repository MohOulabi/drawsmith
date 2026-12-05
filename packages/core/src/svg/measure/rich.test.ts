import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramNode, TextRun } from '../../model/types';
import { roundPx } from '../../text/rules';
import { DEFAULT_THEME } from '../../theme/theme';
import { MEASURER, SHAPES } from '../test-setup';
import { measure } from './measure';
import { joinedText, joinsAcross, layoutRich } from './rich';
import { layoutText, type TextFont, textStyle } from './text-block';

const FONT: TextFont = { size: 14, weight: 400 };
const LH = 1.4;

function node(fields: Partial<DiagramNode>) {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [{ id: 'a', ...fields }],
    edges: [],
  };
  const m = measure(doc, { shapes: SHAPES, measurer: MEASURER });
  return { size: m.sizes.nodes[0], label: m.nodes[0]?.label, notes: m.notes };
}

describe('measuring a label in several looks', () => {
  const text = 'Orders service takes payments and sends receipts';

  it('breaks lines where the plain label breaks', () => {
    const runs: TextRun[] = [
      { text: 'Orders service', textColor: 'rose' },
      { text: ' takes payments and sends receipts' },
    ];
    for (const width of [60, 90, 140, 400]) {
      const rich = layoutRich({ text, runs }, width, FONT, LH, MEASURER);
      const flat = layoutText(text, width, FONT, LH, MEASURER);
      // A colour changes no face, so nothing about the lines changes.
      expect(rich.lines).toEqual(flat.lines);
      expect(rich.widths).toEqual(flat.widths);
      expect(rich.h).toBe(flat.h);
      expect(
        rich.runs
          ?.flat()
          .map(r => r.text)
          .join('')
      ).toBe(rich.lines.join(''));
    }
  });

  it('adds the widths of the stretches of each face', () => {
    const runs: TextRun[] = [
      { text: 'Orders', fontWeight: 700 },
      { text: ' API' },
    ];
    const block = layoutRich(
      { text: 'Orders API', runs },
      400,
      FONT,
      LH,
      MEASURER
    );
    const bold = MEASURER.measure(
      'Orders',
      textStyle({ ...FONT, weight: 700 })
    );
    const rest = MEASURER.measure(' API', textStyle(FONT));
    expect(block.widths[0]).toBe(roundPx(bold + rest));
    expect(block.runs?.[0]?.map(r => r.font.weight)).toEqual([700, 400]);
  });

  it('joins Arabic letters across an edge between faces', () => {
    // خدمة with its middle letters bold: dal joins neither way after it,
    // but kha joins the dal before the edge.
    const word = 'تطبيق';
    expect(joinsAcross(word, 2)).toBe(true);
    expect(joinsAcross('دار', 1)).toBe(false);
    const runs: TextRun[] = [
      { text: 'تط' },
      { text: 'بي', fontWeight: 700 },
      { text: 'ق' },
    ];
    const block = layoutRich({ text: word, runs }, 400, FONT, LH, MEASURER);
    const line = block.runs?.[0] ?? [];
    expect(line.map(r => r.join)).toEqual(['after', 'both', 'before']);
    expect(joinedText(line[1] as never)).toBe('‍بي‍');
    const bold = textStyle({ ...FONT, weight: 700 });
    const regular = textStyle(FONT);
    expect(block.widths[0]).toBe(
      roundPx(
        MEASURER.measure('تط‍', regular) +
          MEASURER.measure('‍بي‍', bold) +
          MEASURER.measure('‍ق', regular)
      )
    );
  });

  it('gives a line holding a larger run its own height', () => {
    const runs: TextRun[] = [
      { text: 'Big', fontScale: 2 },
      { text: '\nsmall' },
    ];
    const block = layoutRich(
      { text: 'Big\nsmall', runs },
      400,
      FONT,
      LH,
      MEASURER
    );
    const lh = roundPx(FONT.size * LH);
    expect(block.tops).toEqual([0, roundPx(28 * LH)]);
    expect(block.h).toBe(roundPx(28 * LH + lh));
    expect(block.baselines?.[1]).toBe(block.baseline);
  });

  it('sizes a node by its rich label and cuts one that does not fit', () => {
    const labelRuns: TextRun[] = [
      { text: 'Payments', fontWeight: 700 },
      { text: ' and refunds for every order we take' },
    ];
    const label = 'Payments and refunds for every order we take';
    const free = node({ label, labelRuns });
    expect(free.label?.runs?.[0]?.[0]).toMatchObject({
      text: 'Payments',
      font: { weight: 700 },
    });
    expect(free.notes).toEqual([]);
    const fixed = node({ label, labelRuns, w: 80, h: 40 });
    const last = fixed.label?.runs?.at(-1) ?? [];
    expect(last.at(-1)?.text).toBe('…');
    expect(fixed.label?.lines.at(-1)?.endsWith('…')).toBe(true);
  });

  it('measures a label with no runs exactly as before', () => {
    const plain = node({ label: 'Orders API' });
    expect(plain.label?.runs).toBeUndefined();
    expect(plain.label?.lines).toEqual(['Orders API']);
    expect(DEFAULT_THEME.node.fontSize).toBeGreaterThan(0);
  });
});
