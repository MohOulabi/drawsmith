import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render/render';
import { defaultShapeRegistry } from '../../shapes/registry';
import { INTER_ARABIC_400_ITALIC } from '../../text/faces/400-italic';
import { DEFAULT_FACES } from '../../text/faces/default';
import { createTableMeasurer } from '../../text/measure';
import type { FaceData } from '../../text/types';
import { DEFAULT_THEME } from '../../theme/theme';
import { firstFamily, quotedFamily } from './fonts';
import { measure } from './measure';

const tables = createTableMeasurer(DEFAULT_FACES);

/** A second family: the bundled italic's tables under a name of their own.
 *  Its widths differ from the upright's on Latin text, so a block measured
 *  with it can be told from one measured with the default. */
const SLANTED: FaceData = {
  ...INTER_ARABIC_400_ITALIC,
  family: 'Slanted Face',
  weight: 500,
  italic: false,
};
const withSlanted = createTableMeasurer([...DEFAULT_FACES, SLANTED]);

const LABEL = 'Payment service';

function doc(fonts: (string | undefined)[]): DiagramDoc {
  return {
    version: 1,
    nodes: fonts.map((font, i) => ({
      id: `n${i}`,
      label: LABEL,
      ...(font !== undefined ? { style: { font } } : {}),
    })),
    edges: [],
  };
}

function labelWidths(d: DiagramDoc, measurer = tables): number[] {
  return measure(d, { shapes: defaultShapeRegistry, measurer }).nodes.map(
    n => n.label.w
  );
}

/** The `font-family` written on each label's text, in node order. */
function drawnFamilies(svg: string): (string | undefined)[] {
  return [...svg.matchAll(/<text [^>]*>Payment service<\/text>/g)].map(
    m => /font-family="([^"]*)"/.exec(m[0])?.[1]
  );
}

describe('font names', () => {
  it('reads the first family of a list', () => {
    expect(firstFamily('"IBM Plex Sans", sans-serif')).toBe('IBM Plex Sans');
    expect(firstFamily("'Noto Sans',serif")).toBe('Noto Sans');
    expect(firstFamily('Courier  New')).toBe('Courier New');
    expect(firstFamily('ui-monospace, Menlo')).toBe('ui-monospace');
    expect(firstFamily('خط النسخ')).toBe('خط النسخ');
  });

  it('quotes a family as one CSS string', () => {
    expect(quotedFamily('Courier New')).toBe("'Courier New'");
    expect(quotedFamily("Bob's Font")).toBe('"Bob\'s Font"');
  });
});

describe('text in a font with no face', () => {
  it('is measured with the default face', () => {
    const w = labelWidths(doc([undefined, 'mono', 'Courier New', 'serif']));
    expect(new Set(w).size).toBe(1);
  });

  it('draws a key in the default font and a host family first', async () => {
    const r = await renderDiagram(
      doc([undefined, 'mono', 'Courier New', '"IBM Plex Sans", serif'])
    );
    if (r.status !== 'ok') throw new Error(r.status);
    expect(drawnFamilies(r.svg)).toEqual([
      undefined,
      undefined,
      "'Courier New', var(--drawsmith-font)",
      "'IBM Plex Sans', var(--drawsmith-font)",
    ]);
    expect(r.deterministic).toBe(false);
  });

  it('says so once per font, naming the elements', async () => {
    const d = doc(['Courier New', 'mono', 'Courier New', "'Courier New'"]);
    d.edges.push({
      id: 'e',
      from: 'n0',
      to: 'n1',
      label: 'calls',
      style: { font: 'Courier New' },
    });
    const r = await renderDiagram(d);
    if (r.status !== 'ok') throw new Error(r.status);
    const said = r.warnings.filter(w => w.code === 'font-not-measured');
    expect(said.map(w => [w.from, w.id])).toEqual([
      ['layout', 'n0'],
      ['layout', 'n1'],
    ]);
    expect(said[0]?.message).toContain('"Courier New" (n0, n2, n3 and 1 more)');
    expect(said[1]?.message).toContain('mono font (n1)');
  });

  it('is deterministic when only keys fall back', async () => {
    const r = await renderDiagram(doc(['mono', 'rounded', 'serif', 'sans']));
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.deterministic).toBe(true);
    expect(r.warnings.map(w => w.code)).toEqual([
      'font-not-measured',
      'font-not-measured',
      'font-not-measured',
    ]);
  });
});

describe('a diagram in the bundled font alone', () => {
  it('says nothing about fonts and is deterministic', async () => {
    const r = await renderDiagram(doc([undefined, 'sans']));
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.warnings).toEqual([]);
    expect(r.deterministic).toBe(true);
    expect(drawnFamilies(r.svg)).toEqual([undefined, undefined]);
  });

  it('is not deterministic when a character is estimated', async () => {
    const r = await renderDiagram('flowchart LR\n  A[Ship 🚀] --> B[用户]');
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.deterministic).toBe(false);
    expect(r.warnings).toEqual([]);
  });
});

describe('a face given for another family', () => {
  it('measures the blocks that name it, and only those', () => {
    const [plain, slanted, bold, other] = labelWidths(
      doc([undefined, 'Slanted Face', 'slanted face', 'Courier New']),
      withSlanted
    );
    const upright = tables.measure(LABEL, { size: 15, weight: 500 });
    const italic = tables.measure(LABEL, {
      size: 15,
      weight: 400,
      italic: true,
    });
    expect(italic).not.toBe(upright);
    expect(plain).toBe(upright);
    expect(slanted).toBe(italic);
    expect(bold).toBe(italic);
    expect(other).toBe(upright);
  });

  it('draws it by name and says nothing', async () => {
    const r = await renderDiagram(
      doc([undefined, '"Slanted Face", serif', 'Courier New']),
      { measurer: withSlanted }
    );
    if (r.status !== 'ok') throw new Error(r.status);
    expect(drawnFamilies(r.svg)).toEqual([
      undefined,
      '&quot;Slanted Face&quot;, serif',
      "'Courier New', var(--drawsmith-font)",
    ]);
    expect(r.warnings.map(w => w.id)).toEqual(['n2']);
  });

  it('measures a key with the first family of its theme stack', async () => {
    const theme = {
      ...DEFAULT_THEME,
      fonts: { ...DEFAULT_THEME.fonts, mono: "'Slanted Face', monospace" },
    };
    const d = doc(['mono', undefined]);
    const [mono, plain] = (
      await Promise.all([
        renderDiagram(d, { measurer: withSlanted, theme }),
        renderDiagram(d, { measurer: withSlanted }),
      ])
    ).map(r => {
      if (r.status !== 'ok') throw new Error(r.status);
      return r;
    });
    expect(mono?.warnings).toEqual([]);
    expect(mono?.deterministic).toBe(true);
    expect(drawnFamilies(mono?.svg ?? '')).toEqual([
      'var(--drawsmith-font-mono)',
      undefined,
    ]);
    expect(mono?.svg).toContain(
      "--drawsmith-font-mono:'Slanted Face', monospace"
    );
    // the default theme's mono stack names no family that has a face
    expect(drawnFamilies(plain?.svg ?? '')).toEqual([undefined, undefined]);
    const widths = measure(d, {
      shapes: defaultShapeRegistry,
      measurer: withSlanted,
      theme,
    }).nodes.map(n => n.label.w);
    expect(widths[0]).not.toBe(widths[1]);
  });

  it('leaves a measurer that cannot name its families as it was', () => {
    const asked: (string | undefined)[] = [];
    const canvasLike = {
      id: 'canvas',
      deterministic: false,
      measure: (text: string, style: { family?: string; size: number }) => {
        asked.push(style.family);
        return tables.measure(text, { size: style.size });
      },
      metrics: () => ({ ascent: 12, descent: 4, lineGap: 0 }),
    };
    const m = measure(doc(['mono', 'Courier New']), {
      shapes: defaultShapeRegistry,
      measurer: canvasLike,
    });
    expect(new Set(asked)).toEqual(new Set(['mono', 'Courier New']));
    expect(m.notes).toEqual([]);
    expect(m.deterministic).toBe(false);
  });
});
