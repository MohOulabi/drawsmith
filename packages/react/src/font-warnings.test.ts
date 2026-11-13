import { describe, expect, it } from 'vitest';
import { drawDiagram } from './diagram/draw';

// The viewer's warnings list holds what sizing says about fonts, as
// renderDiagram's does. Layout runs in this thread: there is no worker here.
describe('the viewer on a font with no face', () => {
  it('says so in its warnings, before layout', async () => {
    const result = await drawDiagram(
      {
        doc: {
          version: 1,
          nodes: [
            { id: 'a', label: 'Typed', style: { font: 'Courier New' } },
            { id: 'b', label: 'Plain' },
          ],
          edges: [],
        },
      },
      { worker: false }
    );
    expect(result?.status).toBe('ok');
    expect(
      result?.warnings.map(w => [w.from, w.code, 'id' in w ? w.id : ''])
    ).toEqual([['layout', 'font-not-measured', 'a']]);
  });
});
