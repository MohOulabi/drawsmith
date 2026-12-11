import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render/render';
import { shapeRegistry } from '../../shapes/registry';
import { FUSTAT_700 } from '../../text/faces/700';
import { DEFAULT_FACES } from '../../text/faces/default';
import { createTableMeasurer } from '../../text/measure';
import type { FaceData } from '../../text/types';
import { createTheme, DEFAULT_THEME } from '../../theme/theme';
import { firstFamily, quotedFamily } from './fonts';
import { measure } from './measure';

const tables = createTableMeasurer(DEFAULT_FACES);

/** A second family: the bundled bold's tables under a name and weight of
 *  their own. Its widths differ from the medium's, so a block measured
 *  with it can be told from one measured with the default. */
const SLANTED: FaceData = {
  ...FUSTAT_700,
  family: 'Slanted Face',
  weight: 500,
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
  return measure(d, { shapes: shapeRegistry(), measurer }).nodes.map(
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
    // serif and rounded name the bundled family first; mono names none
    expect(r.warnings.map(w => w.code)).toEqual(['font-not-measured']);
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
    const size = DEFAULT_THEME.node.fontSize;
    const upright = tables.measure(LABEL, { size, weight: 500 });
    const italic = tables.measure(LABEL, { size, weight: 700 });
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
      shapes: shapeRegistry(),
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
      shapes: shapeRegistry(),
      measurer: canvasLike,
    });
    expect(new Set(asked)).toEqual(new Set(['mono', 'Courier New']));
    expect(m.notes).toEqual([]);
    expect(m.deterministic).toBe(false);
  });
});

describe("a theme's own font", () => {
  const mono = createTheme({
    font: 'mono',
    fonts: { mono: "'Slanted Face', monospace" },
  });
  const all: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', label: LABEL, group: 'g' },
      { id: 'b', label: LABEL, style: { font: 'sans' } },
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b', label: LABEL }],
    groups: [{ id: 'g', label: LABEL }],
  };

  it('sets node labels, edge labels and frame titles the document leaves alone', async () => {
    const r = await renderDiagram(all, { measurer: withSlanted, theme: mono });
    if (r.status !== 'ok') throw new Error(r.status);
    const families = [
      ...r.svg.matchAll(/<text [^>]*>Payment service<\/text>/g),
    ].map(m => /font-family="([^"]*)"/.exec(m[0])?.[1]);
    // the frame's title, the edge's label and the first node take the
    // theme's font; the node that names `sans` keeps it
    expect(
      families.filter(f => f === 'var(--drawsmith-font-mono)')
    ).toHaveLength(3);
    expect(families.filter(f => f === undefined)).toHaveLength(1);
    expect(r.warnings).toEqual([]);
    expect(r.deterministic).toBe(true);
  });

  it('is measured in the face it is drawn in', () => {
    const m = measure(all, {
      shapes: shapeRegistry(),
      measurer: withSlanted,
      theme: mono,
    });
    const [a, b] = m.nodes.map(n => n.label.w);
    expect(a).toBe(
      withSlanted.measure(LABEL, {
        size: 14.5,
        weight: 500,
        family: 'Slanted Face',
      })
    );
    expect(b).not.toBe(a);
  });

  it('falls back to the default font where no face draws it', async () => {
    const r = await renderDiagram(all, {
      measurer: tables,
      theme: createTheme({ font: 'mono' }),
    });
    if (r.status !== 'ok') throw new Error(r.status);
    // the default theme's mono stack names a family no table has, so the
    // labels are measured and drawn in the default font
    expect(r.svg).not.toContain('font-family="var(--drawsmith-font-mono)"');
    expect(r.deterministic).toBe(true);
  });

  it('leaves the default theme as it was', () => {
    expect(Object.hasOwn(DEFAULT_THEME, 'font')).toBe(false);
  });
});
