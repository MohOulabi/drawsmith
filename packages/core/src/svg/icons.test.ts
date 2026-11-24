/**
 * Drawing icons: what a set gives is checked before it is drawn, an icon
 * set changes nothing for nodes it has no icon for, and every corpus
 * document drawn with a complete set keeps its glyphs clear of its labels
 * and its labels inside its boxes.
 */
import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { DEFAULT_THEME } from '../theme/theme';
import {
  combineIcons,
  drawsIcon,
  glyphFor,
  type IconGlyph,
  type IconSet,
} from './icons';
import { iconBlock, measure } from './measure/measure';
import { samples } from './test-docs';
import { fitProblems } from './test-fits';
import {
  BOX_GLYPH,
  EVERY_ICON,
  PERSON_GLYPH,
  RING_GLYPH,
  testSet,
  VENDOR_GLYPH,
} from './test-icons';
import { drawDoc, MEASURER, SHAPES } from './test-setup';

function doc(nodes: DiagramDoc['nodes']): DiagramDoc {
  return { version: 1, nodes, edges: [] };
}

describe('combineIcons', () => {
  it('tries each set in turn, the first that has a name winning', () => {
    const one = (glyphs: Record<string, IconGlyph>): IconSet => ({
      has: name => Object.hasOwn(glyphs, name),
      get: name => (Object.hasOwn(glyphs, name) ? glyphs[name] : undefined),
    });
    const a = one({ server: BOX_GLYPH });
    const b = one({ server: RING_GLYPH, user: PERSON_GLYPH });
    const both = combineIcons([a, b]);
    expect(both.get('server')).toBe(BOX_GLYPH);
    expect(both.get('user')).toBe(PERSON_GLYPH);
    expect(both.has('cloud')).toBe(false);
    expect(both.get('cloud')).toBeUndefined();
    expect(both.sets).toEqual([a, b]);
  });
});

describe('icon sets', () => {
  it('refuses glyphs that cannot be drawn safely', () => {
    const bad: Record<string, unknown> = {
      script: {
        viewBox: [0, 0, 24, 24],
        paths: [{ d: 'M0 0"/><script>x()</script>', paint: 'fill' }],
      },
      noBox: {
        viewBox: [0, 0, 0, 24],
        paths: [{ d: 'M0 0h1', paint: 'fill' }],
      },
      nanBox: {
        viewBox: [0, Number.NaN, 24, 24],
        paths: [{ d: 'M0 0h1', paint: 'fill' }],
      },
      noPaths: { viewBox: [0, 0, 24, 24], paths: [] },
      badPaint: {
        viewBox: [0, 0, 24, 24],
        paths: [{ d: 'M0 0h1', paint: 'url(#x)' }],
      },
      tooMany: {
        viewBox: [0, 0, 24, 24],
        paths: Array.from({ length: 65 }, () => ({
          d: 'M0 0h1',
          paint: 'fill',
        })),
      },
      notObject: 'M0 0h1',
    };
    const set = testSet(bad as unknown as Record<string, IconGlyph>);
    for (const name of Object.keys(bad))
      expect(glyphFor(set, name), name).toBeUndefined();
  });

  it('treats a set that throws as not having the icon', () => {
    const set = {
      has: () => true,
      get: (): IconGlyph => {
        throw new Error('broken');
      },
    };
    expect(drawsIcon({ id: 'a', icon: 'x' }, set)).toBe(false);
  });

  it('never writes what a set gives as it was given', () => {
    const glyph = {
      viewBox: [0, 0, 24, 24] as const,
      paths: [
        {
          d: 'M0 0h4',
          paint: 'stroke' as const,
          color: 'red;background:url(x)',
        },
        { d: 'M1 1h4', paint: 'fill' as const, color: '#ff0000' },
      ],
    };
    const { svg } = drawDoc(doc([{ id: 'a', label: 'A', icon: 'x' }]), {
      icons: testSet({ x: glyph }),
    });
    expect(svg).not.toContain('url(x)');
    expect(svg).toContain('fill="#ff0000"');
  });

  it('keeps a vendor glyph in its own colours', () => {
    const { svg } = drawDoc(
      doc([{ id: 'a', label: 'Queue', shape: 'icon', icon: 'q' }]),
      { icons: testSet({ q: VENDOR_GLYPH }) }
    );
    expect(svg).toContain('fill="#ed7100"');
    expect(svg).toContain('fill="#ffffff"');
  });

  it('changes nothing for a node whose icon the set does not have', () => {
    const d = doc([
      { id: 'a', label: 'Database', icon: 'nope' },
      { id: 'b', label: 'Glyph', shape: 'icon', icon: 'nope' },
    ]);
    const plain = drawDoc(d);
    const withSet = drawDoc(d, { icons: testSet({ database: BOX_GLYPH }) });
    expect(withSet.svg).toBe(plain.svg);
  });

  it('draws the set user glyph as the actor head, in the same room', () => {
    const d: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [{ id: 'u', label: 'Shopper', shape: 'lifeline', icon: 'user' }],
      edges: [],
    };
    const stick = drawDoc(d, { sequence: true });
    const head = drawDoc(d, {
      sequence: true,
      icons: testSet({ user: PERSON_GLYPH }),
    });
    expect(head.measured.sizes).toEqual(stick.measured.sizes);
    expect(head.measured.nodes[0]?.figure).toBe('actor');
    expect(head.svg).toContain('class="drawsmith-icon"');
    expect(stick.svg).not.toContain('class="drawsmith-icon"');
  });

  it('sizes an icon node to its glyph and label, with no box', () => {
    const m = measure(
      doc([
        { id: 'a', label: 'Internet', shape: 'icon', icon: 'x' },
        { id: 'b', label: 'Customer', shape: 'icon', icon: 'x', w: 64, h: 96 },
      ]),
      { shapes: SHAPES, measurer: MEASURER, icons: testSet({ x: BOX_GLYPH }) }
    );
    const [a, b] = m.nodes;
    const th = DEFAULT_THEME.node;
    expect(a?.icon?.size).toBe(th.glyphSize);
    expect(m.sizes.nodes[0]?.h).toBe(
      Math.ceil(th.glyphSize + th.besideGap + (a?.label.h ?? 0))
    );
    expect(m.sizes.nodes[0]?.w).toBe(
      Math.ceil(Math.max(th.glyphSize, a?.label.w ?? 0))
    );
    expect(m.sizes.nodes[1]).toEqual({ id: 'b', w: 64, h: 96 });
    expect(b?.icon?.size).toBe(50);
  });
});

const CORPUS = here('../../../../corpus/json');
const docs: [string, DiagramDoc][] = [
  ...listFiles(CORPUS, '.json').map(
    f =>
      [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
        string,
        DiagramDoc,
      ]
  ),
  ...samples().map(s => [s.name, s.doc] as [string, DiagramDoc]),
];

describe('documents drawn with a complete icon set', () => {
  const withIcons = docs.filter(([, d]) => d.nodes.some(n => n.icon));

  it('covers the documents that use icons', () => {
    expect(withIcons.length).toBeGreaterThanOrEqual(8);
  });

  for (const [name, d] of withIcons)
    it(name, () => {
      const m = measure(d, {
        shapes: SHAPES,
        measurer: MEASURER,
        icons: EVERY_ICON,
      });
      expect(fitProblems(d, m)).toEqual([]);
      const sizes = new Map(m.sizes.nodes.map(s => [s.id, s]));
      for (const t of m.nodes) {
        if (!t.icon) continue;
        const node = d.nodes.find(n => n.id === t.id);
        const size = sizes.get(t.id);
        if (!node || !size) continue;
        const where = `${t.id} (${t.shape})`;
        const alone = t.shape === 'icon' || t.figure === 'actor';
        /* A glyph with room of its own ends above where the label starts.
           Any other is one block with the words, and keeps no room. */
        if (alone)
          expect(t.icon.y + t.icon.size, where).toBeLessThanOrEqual(
            t.iconRoom + 0.01
          );
        else expect(t.iconRoom, where).toBe(0);
        /* Sized to content, the glyph and the label stay in the box. */
        if (node.w === undefined && node.h === undefined) {
          if (alone)
            expect(t.icon.y + t.icon.size, where).toBeLessThanOrEqual(size.h);
          else {
            const block = iconBlock(t.icon, {
              w: t.label.w,
              h: t.label.h + (t.stereotype?.h ?? 0),
            });
            expect(block.w, where).toBeLessThanOrEqual(size.w + 0.01);
            expect(block.h, where).toBeLessThanOrEqual(size.h + 0.01);
          }
          if (t.shape === 'icon') {
            expect(t.label.w, where).toBeLessThanOrEqual(size.w + 0.01);
            expect(t.iconRoom + t.label.h, where).toBeLessThanOrEqual(
              size.h + 0.01
            );
          }
        }
      }
    });
});
