import { afterEach, describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render/render';
import { NOT_DRAWN, notDrawn, notDrawnNotes } from './not-drawn';

/* A field read but not drawn only has to be listed in NOT_DRAWN: sizing
   then says so, and so does every caller that passes sizing's notes on.
   Today the middle label's place is such a field. */

const DOC: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'a', label: 'A', link: '/docs' },
    { id: 'b', label: 'B' },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b', dash: true }],
};

const LISTED = structuredClone(NOT_DRAWN);

afterEach(() => {
  for (const [k, list] of Object.entries(NOT_DRAWN))
    list.splice(0, list.length, ...LISTED[k as keyof typeof NOT_DRAWN]);
});

describe('not-drawn', () => {
  it('is said of nothing a document without listed fields sets', async () => {
    expect(notDrawnNotes(DOC, NOT_DRAWN)).toEqual([]);
    const result = await renderDiagram(DOC);
    expect(result.warnings).toEqual([]);
  });

  it("is said of a label's place, once per field", async () => {
    const placed: DiagramDoc = {
      ...DOC,
      edges: [{ id: 'e', from: 'a', to: 'b', labelAt: 0.3, labelOffset: 4 }],
    };
    expect(notDrawnNotes(placed, NOT_DRAWN).map(n => n.message)).toEqual([
      '"labelAt" on e is read and kept, but this release does not draw it yet.',
      '"labelOffset" on e is read and kept, but this release does not draw it yet.',
    ]);
  });

  it('names the element and the field', () => {
    expect(notDrawn('link', 'a')).toEqual({
      code: 'not-drawn',
      message:
        '"link" on a is read and kept, but this release does not draw it yet.',
      id: 'a',
    });
    expect(notDrawn('direction')).toEqual({
      code: 'not-drawn',
      message:
        'The document\'s "direction" is read and kept, but this release does not draw it yet.',
    });
  });

  it("reaches renderDiagram's warnings once a field is listed", async () => {
    NOT_DRAWN.node.push('link');
    NOT_DRAWN.edge.push('dash');
    NOT_DRAWN.doc.push('direction');
    const result = await renderDiagram(DOC);
    expect(result.status).toBe('ok');
    expect(
      result.warnings.map(w => [w.from, w.code, 'id' in w ? w.id : ''])
    ).toEqual([
      ['layout', 'not-drawn', ''],
      ['layout', 'not-drawn', 'a'],
      ['layout', 'not-drawn', 'e'],
    ]);
  });
});
