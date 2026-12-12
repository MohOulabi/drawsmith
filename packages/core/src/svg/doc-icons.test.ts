/**
 * Icons a document carries: drawn wherever the document is measured, with
 * no icon set from the host, in the node's colour or their own.
 */
import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce/coerce';
import { LIMITS } from '../model/constants';
import { docIconSet } from '../model/icons';
import type { DiagramDoc } from '../model/types';
import { renderDiagram } from '../render/render';
import { validateDoc } from '../schema/validate';
import type { IconSet } from './icons';
import { measure } from './measure/measure';
import { BOX_GLYPH } from './test-icons';
import { drawDoc, MEASURER, SHAPES } from './test-setup';

const LOGO = {
  id: 'logo',
  viewBox: [0, 0, 24, 24] as [number, number, number, number],
  paths: [
    { d: 'M2 2h20v20H2z', paint: 'fill' as const, color: '#ff0000' },
    { d: 'M6 6L18 18', paint: 'stroke' as const, color: '#00ff00' },
  ],
};

function doc(extra: Partial<DiagramDoc> = {}): DiagramDoc {
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'Mine', icon: 'doc:logo' },
      { id: 'b', label: 'Whole', icon: 'doc:logo', shape: 'icon' },
    ],
    edges: [],
    icons: [LOGO],
    ...extra,
  };
}

describe('the icons a document carries', () => {
  it('are a set of their own, each named doc:<id>', () => {
    const d = doc();
    const set = docIconSet(d);
    expect(set?.names?.()).toEqual(['doc:logo']);
    expect(set?.has('doc:logo')).toBe(true);
    expect(set?.has('logo')).toBe(false);
    // The same list gives the same set, so its glyphs are read once.
    expect(docIconSet(d)).toBe(set);
    expect(docIconSet({})).toBeUndefined();
  });

  it('are drawn with no icon set given', () => {
    const measured = measure(doc(), { shapes: SHAPES, measurer: MEASURER });
    expect(measured.nodes.map(n => n.icon !== undefined)).toEqual([true, true]);
    expect(measured.nodes[1]?.shape).toBe('icon');
    expect(measured.notes).toEqual([]);
  });

  it('take the node colour unless they keep their own', () => {
    const plain = drawDoc(doc()).svg;
    expect(plain).not.toContain('#ff0000');
    const kept = drawDoc(doc({ icons: [{ ...LOGO, colors: 'keep' }] })).svg;
    expect(kept).toContain('fill="#ff0000"');
    expect(kept).toContain('stroke="#00ff00"');
  });

  it('win over a host set that has the same name', () => {
    const host: IconSet = {
      has: name => name === 'doc:logo' || name === 'server',
      get: () => BOX_GLYPH,
    };
    const own = measure(doc(), {
      shapes: SHAPES,
      measurer: MEASURER,
      icons: host,
    });
    expect(own.nodes[0]?.icon?.glyph.paths).toHaveLength(2);
    // The host's icons are still drawn beside them.
    const mixed = measure(
      doc({
        nodes: [
          { id: 'a', icon: 'server' },
          { id: 'b', icon: 'doc:logo' },
        ],
      }),
      { shapes: SHAPES, measurer: MEASURER, icons: host }
    );
    expect(mixed.nodes.map(n => n.icon?.glyph.paths.length)).toEqual([
      BOX_GLYPH.paths.length,
      2,
    ]);
  });

  it('are reported when a node names one the document lacks', () => {
    const measured = measure(doc({ icons: [] }), {
      shapes: SHAPES,
      measurer: MEASURER,
    });
    expect(measured.notes.map(n => n.code)).toEqual(['icon-not-drawn']);
  });

  it('are not drawn when their path data is not path data', () => {
    const bad = doc({
      icons: [{ ...LOGO, paths: [{ d: 'M0 0 nonsense', paint: 'fill' }] }],
    });
    const measured = measure(bad, { shapes: SHAPES, measurer: MEASURER });
    expect(measured.nodes[0]?.icon).toBeUndefined();
    expect(measured.notes.map(n => n.code)).toEqual(['icon-not-drawn']);
  });

  it('reach a picture drawn in one call', async () => {
    const out = await renderDiagram(
      doc({ icons: [{ ...LOGO, colors: 'keep' }] })
    );
    expect(out.status).toBe('ok');
    if (out.status !== 'ok') return;
    expect(out.svg).toContain('#ff0000');
    expect(out.warnings).toEqual([]);
  });
});

describe('reading a document that carries icons', () => {
  it('takes a valid one as it is', () => {
    const d = doc({ icons: [{ ...LOGO, colors: 'keep' }] });
    expect(validateDoc(d).ok).toBe(true);
    const read = coerceDoc(d);
    expect(read.notes).toEqual([]);
    expect(read.doc).toEqual(d);
  });

  it('leaves out icons it cannot use and keeps the rest', () => {
    const read = coerceDoc({
      nodes: [],
      edges: [],
      icons: [
        LOGO,
        { ...LOGO, id: 'markup', paths: [{ d: '<script>', paint: 'fill' }] },
        { ...LOGO, id: 'no paths', paths: [] },
        { ...LOGO, id: 'flat', viewBox: [0, 0, 0, 24] },
        { ...LOGO, id: 'bad id!' },
        { id: 'nothing' },
        'not an icon',
        // The first of an id is the one kept.
        { ...LOGO, paths: [{ d: 'M0 0h1', paint: 'stroke' }] },
      ],
    });
    expect(read.doc.icons).toEqual([LOGO]);
    expect(validateDoc(read.doc).ok).toBe(true);
  });

  it('keeps at most as many as a document may carry', () => {
    const icons = Array.from({ length: LIMITS.docIcons + 5 }, (_, i) => ({
      ...LOGO,
      id: `i${i}`,
    }));
    const read = coerceDoc({ nodes: [], edges: [], icons });
    expect(read.doc.icons).toHaveLength(LIMITS.docIcons);
    expect(validateDoc({ version: 1, nodes: [], edges: [], icons }).ok).toBe(
      false
    );
  });

  it('refuses in strict validation what coercion leaves out', () => {
    const invalid = (icon: unknown) =>
      validateDoc({ version: 1, nodes: [], edges: [], icons: [icon] }).ok;
    expect(invalid(LOGO)).toBe(true);
    expect(invalid({ ...LOGO, paths: [] })).toBe(false);
    expect(invalid({ ...LOGO, id: 'bad id!' })).toBe(false);
    expect(invalid({ ...LOGO, viewBox: [0, 0, 0, 24] })).toBe(false);
    expect(invalid({ ...LOGO, extra: 1 })).toBe(false);
    expect(
      invalid({ ...LOGO, paths: [{ d: 'M0 0"/><script>', paint: 'fill' }] })
    ).toBe(false);
    const twice = validateDoc({
      version: 1,
      nodes: [],
      edges: [],
      icons: [LOGO, LOGO],
    });
    expect(twice.ok ? [] : twice.issues.map(i => i.code)).toEqual([
      'duplicate-id',
    ]);
  });
});
