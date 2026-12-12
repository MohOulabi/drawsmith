import { describe, expect, it } from 'vitest';
import type { Scene, SceneElement, SceneItem } from '../scene/types';
import { itemAttributes, itemLink } from './item';
import { elementToSvg, renderSvg } from './render-svg';

const BOX: SceneElement = {
  type: 'path',
  d: 'M0,0 H10 V10 H0 Z',
  fill: 'none',
  stroke: '#000',
};

function scene(item: SceneItem): Scene {
  return {
    viewBox: { x: 0, y: 0, w: 10, h: 10 },
    title: 'T',
    description: 'D',
    items: [item],
  };
}

describe('what an item group carries', () => {
  it('writes the class, the kind and the id, in that order', () => {
    expect(itemAttributes({ kind: 'node', id: 'a', part: 'node' })).toEqual([
      ['data-drawsmith-part', 'node'],
      ['data-drawsmith-kind', 'node'],
      ['data-drawsmith-id', 'a'],
    ]);
    expect(itemAttributes({ kind: 'background', part: 'background' })).toEqual([
      ['data-drawsmith-part', 'background'],
      ['data-drawsmith-kind', 'background'],
    ]);
  });

  it('writes an opacity after them, through the number formatter', () => {
    expect(
      itemAttributes({ kind: 'edge', id: 'e', part: 'edge', opacity: 0.4 })
    ).toEqual([
      ['data-drawsmith-part', 'edge'],
      ['data-drawsmith-kind', 'edge'],
      ['data-drawsmith-id', 'e'],
      ['opacity', '0.4'],
    ]);
    expect(
      itemAttributes({ kind: 'node', part: 'node', opacity: 0 }).at(-1)
    ).toEqual(['opacity', '0']);
    expect(
      itemAttributes({ kind: 'node', part: 'node', opacity: Number.NaN })
    ).toHaveLength(2);
  });

  it('gives a link a document would keep and no other', () => {
    for (const href of ['https://example.com/a', 'mailto:a@b.c', '/docs', '#x'])
      expect(itemLink({ href })).toBe(href);
    for (const href of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,x',
      'a b',
      '',
    ])
      expect(itemLink({ href })).toBeUndefined();
    expect(itemLink({})).toBeUndefined();
    expect(itemLink({ href: 7 as unknown as string })).toBeUndefined();
  });
});

describe('the SVG string and the item words', () => {
  it('writes a scene without them as it always did', () => {
    const svg = renderSvg(
      scene({ kind: 'node', id: 'a', part: 'node', elements: [BOX] })
    );
    expect(svg).toContain(
      '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="a"><path d="M0,0 H10 V10 H0 Z" fill="none" stroke="#000"/></g>'
    );
  });

  it('wraps a linked item in a link directly inside its group', () => {
    const svg = renderSvg(
      scene({
        kind: 'node',
        id: 'a',
        part: 'node',
        href: 'https://example.com/?a=1&b=2',
        opacity: 0.5,
        elements: [BOX],
      })
    );
    expect(svg).toContain(
      '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="a" opacity="0.5"><a href="https://example.com/?a=1&amp;b=2"><path '
    );
    expect(svg).toContain('/></a></g>');
  });

  it('never writes a link a document would refuse', () => {
    const svg = renderSvg(
      scene({
        kind: 'node',
        id: 'a',
        part: 'node',
        href: 'javascript:alert(1)',
        elements: [BOX],
      })
    );
    expect(svg).not.toContain('<a');
    expect(svg).not.toContain('javascript');
  });

  it("writes a record's opacity last", () => {
    expect(elementToSvg({ ...BOX, opacity: 0.25 })).toBe(
      '<path d="M0,0 H10 V10 H0 Z" fill="none" stroke="#000" opacity="0.25"/>'
    );
    expect(
      elementToSvg({
        type: 'g',
        transform: 'translate(1 2)',
        opacity: 0.5,
        children: [],
      })
    ).toBe('<g transform="translate(1 2)" opacity="0.5"></g>');
    expect(
      elementToSvg({
        type: 'text',
        x: 0,
        y: 0,
        fill: '#000',
        fontSize: 10,
        textAnchor: 'start',
        opacity: 0.5,
        text: 'a',
      })
    ).toBe(
      '<text x="0" y="0" fill="#000" font-size="10" text-anchor="start" opacity="0.5">a</text>'
    );
  });

  it('leaves out a record of a type it does not know, and draws the rest', () => {
    const image = {
      type: 'image',
      href: 'a.png',
    } as unknown as SceneElement;
    expect(elementToSvg(image)).toBe('');
    const svg = renderSvg(
      scene({
        kind: 'node',
        id: 'a',
        part: 'node',
        elements: [image, BOX],
      })
    );
    expect(svg).toContain('data-drawsmith-id="a"><path ');
    expect(svg).not.toContain('image');
  });
});
