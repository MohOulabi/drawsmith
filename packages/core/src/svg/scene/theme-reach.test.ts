import { describe, expect, it } from 'vitest';
import type { ShapeDefinition } from '../../shapes/types';
import { createTheme, type ThemeOverrides } from '../../theme/theme';
import { shapeElements } from '../shapes/elements';
import { samples } from '../test-docs';
import { drawDoc } from '../test-setup';

/* Every size the scene draws comes from the theme: each case changes one
   value and finds the drawing changed where that value is used. The
   defaults are today's numbers, which the golden SVGs hold. */

function sample(name: string) {
  const s = samples().find(x => x.name === name);
  if (!s) throw new Error(`no sample ${name}`);
  return s;
}

function svgOf(name: string, overrides?: ThemeOverrides): string {
  const s = sample(name);
  const theme = overrides ? createTheme(overrides) : undefined;
  return drawDoc(s.doc, {
    columns: s.columns,
    sequence: name.startsWith('sequence'),
    ...(theme ? { theme } : {}),
  }).svg;
}

const CASES: [string, string, ThemeOverrides][] = [
  [
    'the built-in rectangle radius',
    'shapes',
    { node: { radii: { rect: 17 } } },
  ],
  ['the round shape radius', 'shapes', { node: { radii: { round: 23 } } }],
  ['the lifeline radius', 'sequence', { node: { radii: { lifeline: 21 } } }],
  ['the frame title padding', 'groups', { frame: { titlePad: 11 } }],
  ['the collapsed card offset', 'groups', { frame: { stackOffset: 13 } }],
  [
    'the key column weight',
    'class-and-er',
    { compartment: { keyWeight: 400 } },
  ],
  ['the section rule dash', 'sequence', { sequence: { sectionDash: '2 9' } }],
  ['the guard backing padding', 'sequence', { sequence: { labelPad: 9 } }],
  ['the guard backing radius', 'sequence', { sequence: { labelRadius: 0 } }],
  ['the activation bar radius', 'sequence', { sequence: { barRadius: 0 } }],
];

describe('values the theme carries', () => {
  it.each(CASES)('%s reaches the drawing', (_what, name, overrides) => {
    expect(svgOf(name, overrides)).not.toBe(svgOf(name));
  });

  it('the actor stroke reaches the person figure', () => {
    const doc = {
      version: 1 as const,
      kind: 'sequence' as const,
      nodes: [
        { id: 'p', label: 'Person', shape: 'lifeline' as const, icon: 'user' },
      ],
      edges: [],
    };
    const thick = createTheme({ sequence: { actorStrokeWidth: 3.5 } });
    const drawn = drawDoc(doc, { sequence: true, theme: thick }).svg;
    expect(drawn).toContain('stroke-width="3.5"');
    expect(drawDoc(doc, { sequence: true }).svg).not.toContain(
      'stroke-width="3.5"'
    );
  });

  it('a node style radius still wins over the theme', () => {
    const doc = {
      version: 1 as const,
      nodes: [{ id: 'a', label: 'A', style: { radius: 4 } }],
      edges: [],
    };
    const theme = createTheme({ node: { radii: { rect: 30 } } });
    expect(drawDoc(doc, { theme }).svg).toBe(drawDoc(doc).svg);
  });

  it('the text size reaches a shape part that gives none', () => {
    const def: ShapeDefinition = {
      name: 'custom:tag',
      size: { w: 40, h: 20 },
      outline: (w, h) => `M0 0 H${w} V${h} H0 Z`,
      parts: () => [{ type: 'text', x: 4, y: 12, text: 'T' }],
    };
    const node = { id: 'n', shape: 'custom:tag' as const };
    const box = { x: 0, y: 0, w: 40, h: 20 };
    const style = { fill: 'none', stroke: 'black' };
    const text = (size?: number) =>
      shapeElements(def, node, box, {
        ...style,
        ...(size ? { textSize: size } : {}),
      }).children.find(c => c.type === 'text');
    expect(text()).toMatchObject({ fontSize: 12 });
    expect(text(9)).toMatchObject({ fontSize: 9 });
  });
});
