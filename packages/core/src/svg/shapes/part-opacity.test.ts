import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render/render';
import type { ShapeDefinition, ShapePart } from '../../shapes/types';
import { type ShapeStyle, shapeElements } from './elements';
import { shapeSvg } from './serialize';

const STYLE: ShapeStyle = { fill: 'FILL', stroke: 'STROKE', strokeWidth: 1.6 };
const BOX = { x: 0, y: 0, w: 120, h: 60 };
const NODE = { id: 'a', shape: 'custom:card' as const };

function card(parts: readonly ShapePart[]): ShapeDefinition {
  return {
    name: 'custom:card',
    size: { w: 120, h: 60 },
    outline: (w, h) => `M0 0H${w}V${h}H0Z`,
    parts: () => parts,
  };
}

const PARTS: readonly ShapePart[] = [
  { type: 'path', d: 'M0 0H120V16H0Z', paint: 'solid', opacity: 0.25 },
  { type: 'line', x1: 0, y1: 16, x2: 120, y2: 16, opacity: 0.5 },
  { type: 'text', x: 60, y: 12, text: 'Card', opacity: 0.75 },
  { type: 'line', x1: 0, y1: 40, x2: 120, y2: 40 },
];

describe("a shape part's opacity", () => {
  it('is carried to the record of each kind of part', () => {
    const { children } = shapeElements(card(PARTS), NODE, BOX, STYLE);
    // The outline first, which takes none, then the parts in order.
    expect(
      children.map(el => [el.type, 'opacity' in el ? el.opacity : undefined])
    ).toEqual([
      ['path', undefined],
      ['path', 0.25],
      ['line', 0.5],
      ['text', 0.75],
      ['line', undefined],
    ]);
  });

  it('is absent from a record at 1, and for a value that is not a share', () => {
    const odd = [1, 1.5, -0.1, Number.NaN, '0.5'].map(
      opacity =>
        ({ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, opacity }) as ShapePart
    );
    const { children } = shapeElements(card(odd), NODE, BOX, STYLE);
    for (const el of children) expect('opacity' in el).toBe(false);
  });

  it('keeps 0, a part that is there and not seen', () => {
    const { children } = shapeElements(
      card([{ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, opacity: 0 }]),
      NODE,
      BOX,
      STYLE
    );
    expect(children[1]).toMatchObject({ type: 'line', opacity: 0 });
  });

  it('is written by shapeSvg and by a whole drawing', async () => {
    expect(shapeSvg(card(PARTS), NODE, BOX, STYLE)).toContain(
      '<path d="M0 0H120V16H0Z" fill="STROKE" stroke="none" opacity="0.25"/>'
    );
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ ...NODE, label: 'A', style: { opacity: 0.5 } }],
      edges: [],
    };
    const r = await renderDiagram(doc, { shapes: [card(PARTS)] });
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.warnings).toEqual([]);
    // The node's own opacity is on its group, each part's on the part.
    expect(r.svg).toMatch(
      /<g data-drawsmith-part="node"[^>]* opacity="0\.5"><g class="drawsmith-shape" data-drawsmith-shape="custom:card"/
    );
    expect(r.svg.match(/ opacity="[^"]+"/g)).toEqual([
      ' opacity="0.5"',
      ' opacity="0.25"',
      ' opacity="0.5"',
      ' opacity="0.75"',
    ]);
  });
});
