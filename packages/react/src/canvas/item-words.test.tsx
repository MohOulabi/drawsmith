import type { Scene, SceneItem } from '@drawsmith/core/svg';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createFarBuilder } from '../diagram/far';
import { FarItems } from '../diagram/far-layer';
import { SceneItems } from '../diagram/scene';
import { CanvasItems } from './items';

const NODE: SceneItem = {
  kind: 'node',
  id: 'a',
  part: 'node',
  opacity: 0.4,
  elements: [
    {
      type: 'path',
      d: 'M0,0 H10 V10 H0 Z',
      fill: 'none',
      stroke: '#000',
      opacity: 0.5,
    },
    { type: 'image' } as unknown as SceneItem['elements'][number],
  ],
};

const FRAME: SceneItem = {
  kind: 'group',
  id: 'f',
  part: 'frame',
  opacity: 0.3,
  elements: [
    { type: 'path', d: 'M0,0 H90 V90 H0 Z', fill: '#eee', stroke: 'none' },
  ],
};

const SCENE: Scene = {
  viewBox: { x: 0, y: 0, w: 100, h: 100 },
  title: 'T',
  description: 'D',
  items: [FRAME, NODE],
};

const GROUP =
  '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="a" opacity="0.4">' +
  '<path d="M0,0 H10 V10 H0 Z" fill="none" stroke="#000" opacity="0.5"></path></g>';

describe('an item with an opacity, in every React writer', () => {
  it('is written by the viewer as the SVG string writes it', () => {
    expect(renderToStaticMarkup(<SceneItems scene={SCENE} />)).toContain(GROUP);
  });

  it('is written by the large canvas the same, moved or not', () => {
    const still = renderToStaticMarkup(
      <CanvasItems scene={SCENE} shift={() => undefined} />
    );
    expect(still).toContain(GROUP);
    const moved = renderToStaticMarkup(
      <CanvasItems scene={SCENE} shift={item => ({ base: item, x: 5, y: 0 })} />
    );
    expect(moved).toContain(
      'data-drawsmith-id="a" opacity="0.4" transform="translate(5 0)"'
    );
  });

  it('is written from far away without its tags', () => {
    const builder = createFarBuilder();
    builder.build(SCENE);
    const shifted: SceneItem = {
      ...NODE,
      elements: [
        { type: 'g', transform: 'translate(5 0)', children: NODE.elements },
      ],
    };
    const html = renderToStaticMarkup(
      <FarItems
        drawing={builder.build({ ...SCENE, items: [FRAME, shifted] })}
      />
    );
    expect(html).toContain('<g data-drawsmith-part="frame" opacity="0.3">');
    expect(html).toContain(
      '<g transform="translate(5 0)"><g data-drawsmith-part="node" opacity="0.4">'
    );
    expect(html).not.toContain('data-drawsmith-kind');
    expect(html).not.toContain('image');
  });
});
