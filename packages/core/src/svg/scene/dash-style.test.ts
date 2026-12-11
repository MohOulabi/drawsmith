import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { createTheme } from '../../theme';
import { DASH_STYLE_PATTERNS } from '../scene-words.losses';
import { dashes } from '../test-docs';
import { drawDoc } from '../test-setup';
import type { Scene } from './types';

/** The dash patterns drawn on the items of `id`, in order. */
function patterns(scene: Scene, id: string, part?: string): string[] {
  return scene.items
    .filter(i => i.id === id && (part === undefined || i.part === part))
    .flatMap(i => JSON.stringify(i).match(/"strokeDasharray":"[^"]*"/g) ?? [])
    .map(m => m.slice(19, -1));
}

describe('dotted lines and outlines', () => {
  const { scene, svg } = drawDoc(dashes().doc, { columns: 2 });

  it('are written in the SVG as the list of what each output keeps says', () => {
    const written = [...svg.matchAll(/ stroke-dasharray="([^"]*)"/g)].map(
      m => m[1]
    );
    expect(written).toEqual(DASH_STYLE_PATTERNS);
  });

  it("draw a dotted node, frame and line in the theme's dot", () => {
    expect(patterns(scene, 'next')).toEqual(['1.5 3']);
    expect(patterns(scene, 'idea')).toEqual(['1.5 3']);
    expect(patterns(scene, 'later', 'frame')).toEqual(['1.5 3']);
    expect(patterns(scene, 'd1', 'edge')).toEqual(['1.5 3']);
    expect(patterns(scene, 'd3', 'edge')).toEqual(['1.5 3']);
  });

  it("leave dashed ones in the theme's dash, and solid ones solid", () => {
    expect(patterns(scene, 'now')).toEqual(['4 4']);
    expect(patterns(scene, 'd2', 'edge')).toEqual(['4 4']);
    // Dots on an outline that is not dashed change nothing.
    expect(patterns(scene, 'maybe')).toEqual([]);
  });

  it('dot only the outline and the line, never a head or a label', () => {
    const head = scene.items
      .find(i => i.id === 'd3' && i.part === 'edge')
      ?.elements.filter(e => e.type === 'path');
    expect(head?.length).toBeGreaterThan(1);
    expect(head?.slice(1).every(e => !('strokeDasharray' in e))).toBe(true);
  });

  it("take the theme's own dots, a frame's before the lines'", () => {
    const theme = createTheme({
      edge: { dot: '1 5' },
      frame: { dash: '6 2', dot: '2 2' },
    });
    const drawn = drawDoc(dashes().doc, { columns: 2, theme }).scene;
    expect(patterns(drawn, 'next')).toEqual(['1 5']);
    expect(patterns(drawn, 'd1', 'edge')).toEqual(['1 5']);
    expect(patterns(drawn, 'later', 'frame')).toEqual(['2 2']);
  });

  it('dot a frame the theme dashes, and a reply that is dashed by its kind', () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [{ id: 'g', style: { dashStyle: 'dotted' } }],
      nodes: [{ id: 'a', group: 'g' }, { id: 'b' }],
      edges: [
        {
          id: 'r',
          from: 'a',
          to: 'b',
          variant: 'message',
          messageType: 'return',
          dashStyle: 'dotted',
        },
      ],
    };
    const theme = createTheme({ frame: { dash: '6 2' } });
    const drawn = drawDoc(doc, { columns: 2, theme }).scene;
    expect(patterns(drawn, 'g', 'frame')).toEqual(['1.5 3']);
    expect(patterns(drawn, 'r', 'edge')).toEqual(['1.5 3']);
    // A frame the theme leaves solid stays solid.
    expect(patterns(drawDoc(doc, { columns: 2 }).scene, 'g', 'frame')).toEqual(
      []
    );
  });
});
