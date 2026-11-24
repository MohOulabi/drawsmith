/* What a shape draws of a node's look, read from its own definition, so a
   panel offers a setting only where it shows. */
import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { measure } from '../svg/measure/measure';
import { BOX_GLYPH, testSet } from '../svg/test-icons';
import { MEASURER } from '../svg/test-setup';
import { shapeDraws } from './draws';
import { shapeRegistry } from './registry';
import type { ShapeDefinition } from './types';

const BOX = 'M0 0H10V10H0Z';
const HOST: ShapeDefinition[] = [
  { name: 'custom:plain', size: { w: 100, h: 50 }, outline: () => BOX },
  {
    name: 'custom:words',
    size: { w: 100, h: 50 },
    outline: () => BOX,
    outlinePaint: 'none',
    icon: false,
  },
  {
    name: 'custom:drawn',
    size: { w: 100, h: 50 },
    outline: () => BOX,
    outlinePaint: 'none',
    radius: true,
    parts: () => [{ type: 'path', d: BOX, paint: 'body' }],
  },
  {
    name: 'custom:ruled',
    size: { w: 100, h: 50 },
    outline: () => BOX,
    outlinePaint: 'none',
    parts: () => [{ type: 'path', d: 'M0 5H10', paint: 'line' }],
  },
];
const SHAPES = shapeRegistry(HOST);

describe('shapeDraws', () => {
  it('answers for the built-in shapes', () => {
    const all = { fill: true, outline: true, radius: true, icon: true };
    expect(shapeDraws(SHAPES.get('rect'))).toEqual(all);
    expect(shapeDraws(SHAPES.get('diamond'))).toEqual({
      ...all,
      radius: false,
    });
    // Words alone: no box to fill or outline, and no icon.
    expect(shapeDraws(SHAPES.get('text'))).toEqual({
      fill: false,
      outline: false,
      radius: false,
      icon: false,
    });
    // A node that is its icon draws the icon and nothing round it.
    expect(shapeDraws(SHAPES.get('icon'))).toMatchObject({
      fill: false,
      outline: false,
      icon: true,
    });
    for (const name of ['lifeline', 'fragment', 'final', 'bar', 'control'])
      expect(shapeDraws(SHAPES.get(name)).icon, name).toBe(false);
  });

  it('answers for a shape of the host by what its definition says', () => {
    expect(shapeDraws(SHAPES.get('custom:plain'))).toEqual({
      fill: true,
      outline: true,
      radius: false,
      icon: true,
    });
    expect(shapeDraws(SHAPES.get('custom:words'))).toEqual({
      fill: false,
      outline: false,
      radius: false,
      icon: false,
    });
    // Parts that paint a body are a fill and an outline.
    expect(shapeDraws(SHAPES.get('custom:drawn'))).toEqual({
      fill: true,
      outline: true,
      radius: true,
      icon: true,
    });
    // Parts that only rule lines are an outline and no fill.
    expect(shapeDraws(SHAPES.get('custom:ruled'))).toMatchObject({
      fill: false,
      outline: true,
    });
  });

  it('refuses a definition whose icon is not true or false', () => {
    expect(() =>
      shapeRegistry([{ ...HOST[0], name: 'custom:bad', icon: 'no' } as never])
    ).toThrow(/icon must be true or false/);
  });
});

describe('a shape that draws no icon', () => {
  it('leaves the node icon unread, so its size is the one without', () => {
    const icons = testSet({ box: BOX_GLYPH });
    const doc = (icon?: string): DiagramDoc => ({
      version: 1,
      nodes: [
        { id: 'a', label: 'Words', shape: 'text', ...(icon && { icon }) },
        {
          id: 'b',
          label: 'Host',
          shape: 'custom:words',
          ...(icon && { icon }),
        },
        {
          id: 'c',
          label: 'Plain',
          shape: 'custom:plain',
          ...(icon && { icon }),
        },
      ],
      edges: [],
    });
    const options = { shapes: SHAPES, measurer: MEASURER, icons };
    const without = measure(doc(), options);
    const withIcon = measure(doc('box'), options);
    expect(withIcon.nodes.map(n => n.icon !== undefined)).toEqual([
      false,
      false,
      true,
    ]);
    expect(withIcon.sizes.nodes.slice(0, 2)).toEqual(
      without.sizes.nodes.slice(0, 2)
    );
    expect(withIcon.sizes.nodes[2]?.h).toBeGreaterThan(
      without.sizes.nodes[2]?.h ?? 0
    );
  });
});
