import { describe, expect, it, vi } from 'vitest';
import { drawDiagram } from './diagram/draw';

// A field read but not drawn, as the first such field will be listed.
vi.mock('../../core/src/svg/measure/not-drawn', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  NOT_DRAWN: { doc: [], node: ['link'], edge: [], group: [] },
}));

describe('the viewer on a field it does not draw', () => {
  it('says so in its warnings, with the element', async () => {
    const result = await drawDiagram(
      {
        doc: {
          version: 1,
          nodes: [{ id: 'a', label: 'A', link: '/docs' }, { id: 'b' }],
          edges: [],
        },
      },
      { worker: false }
    );
    expect(result?.status).toBe('ok');
    expect(
      result?.warnings.map(w => [w.from, w.code, 'id' in w ? w.id : ''])
    ).toEqual([['layout', 'not-drawn', 'a']]);
  });
});
