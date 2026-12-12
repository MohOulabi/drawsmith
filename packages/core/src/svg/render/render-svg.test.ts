import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import type { Scene, SceneItem } from '../scene/types';
import { drawDoc } from '../test-setup';
import { elementToSvg, escapeText, renderSvg } from './render-svg';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a<1>', label: 'Tom & "Jerry" <3>', w: 260 },
    { id: 'b', label: 'B' },
  ],
  edges: [{ id: 'e', from: 'a<1>', to: 'b', label: 'x > y' }],
};

describe('the SVG string', () => {
  const { scene, svg } = drawDoc(DOC);

  it('is one standalone svg element with an accessible name', () => {
    expect(
      svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" id="drawsmith-')
    ).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toMatch(
      /role="img" aria-labelledby="(drawsmith-[0-9a-f]{8})-title \1-desc"/
    );
    expect(svg).toContain('<title id="');
    expect(svg).toContain('>Flowchart</title>');
    expect(svg).toContain('2 nodes and 1 connection</desc>');
  });

  it('takes its viewBox and size from the scene', () => {
    const vb = scene.viewBox;
    expect(svg).toContain(`viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}"`);
    expect(svg).toContain(`width="${vb.w}" height="${vb.h}"`);
  });

  it('escapes text and ids', () => {
    expect(svg).toContain('>Tom &amp; &quot;Jerry&quot; &lt;3&gt;</text>');
    expect(svg).toContain('data-drawsmith-id="a&lt;1&gt;"');
    expect(svg).toContain('>x &gt; y</text>');
    expect(escapeText('<&>"')).toBe('&lt;&amp;&gt;&quot;');
  });

  it('never writes -0, an exponent, a marker or a foreignObject', () => {
    const numbers = svg
      .replace(/<style>.*<\/style>/, '')
      .replace(/drawsmith-[0-9a-f]{8}\b/g, '')
      .replace(/#[0-9a-f]{3,8}/gi, '');
    expect(numbers).not.toMatch(/[^0-9.]-0[^.0-9]/);
    expect(numbers).not.toMatch(/\d[eE][+-]?\d/);
    expect(svg).not.toContain('<marker');
    expect(svg).not.toContain('foreignObject');
  });

  it('embeds the colours, or leaves them to the page', () => {
    expect(svg).toContain('<style>#drawsmith-');
    expect(svg).toContain('@media (prefers-color-scheme:dark)');
    const light = renderSvg(scene, { colors: 'light' });
    expect(light).not.toContain('@media');
    const page = renderSvg(scene, { colors: 'page' });
    expect(page).not.toContain('<style>');
    expect(page).toContain('var(--drawsmith-slate)');
  });

  it('can leave the background out', () => {
    expect(svg).toContain('data-drawsmith-part="background"');
    expect(renderSvg(scene, { background: false })).not.toContain(
      'data-drawsmith-part="background"'
    );
  });

  it('gives each diagram its own ids, the same every time', () => {
    const other = drawDoc({
      ...DOC,
      nodes: [{ id: 'z', label: 'Z' }],
      edges: [],
    });
    const id = (s: string) => /id="([^"]+)"/.exec(s)?.[1];
    expect(id(svg)).not.toBe(id(other.svg));
    expect(id(renderSvg(scene, { colors: 'dark' }))).not.toBe(id(svg));
    expect(drawDoc(DOC).svg).toBe(svg);
    const mine = renderSvg(scene, { idPrefix: 'docs-intro' });
    expect(mine).toContain('id="docs-intro"');
    expect(mine).toContain('<style>#docs-intro{');
    expect(renderSvg(scene, { idPrefix: 'a b"c' })).toContain('id="abc"');
  });

  it('writes attributes in a fixed order, whatever the record key order', () => {
    const shuffled: Scene = JSON.parse(JSON.stringify(scene), (_k, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).reverse())
        : v
    );
    expect(renderSvg(shuffled)).toBe(svg);
  });

  it('writes the records a React renderer would map', () => {
    const item = scene.items.find(i => i.part === 'node') as SceneItem;
    const text = item.elements.find(e => e.type === 'text');
    expect(text && elementToSvg(text)).toMatch(
      /^<text x="[\d.]+" y="[\d.]+" fill="var\(--drawsmith-ink\)" font-size="14.5" font-weight="500" text-anchor="middle">/
    );
  });
});
