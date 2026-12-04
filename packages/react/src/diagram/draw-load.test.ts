import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawDiagram } from './draw';

/* In a page, the engine's files can fail to arrive and never fail either:
   a server that refuses the page's address can leave the requests open.
   Here the scene builder's entry never settles, as such a file would, and
   the drawing must end as an error that says what to do, never a picture
   that stays on "Drawing the diagram". */
vi.mock('@drawsmith/core/svg', () => new Promise(() => {}));

afterEach(() => {
  vi.useRealTimers();
});

describe('a drawing whose code never arrives', () => {
  it('ends as an error after twenty seconds, and not before', async () => {
    vi.useFakeTimers();
    let result: Awaited<ReturnType<typeof drawDiagram>> | undefined;
    void drawDiagram(
      { doc: { nodes: [{ id: 'a', label: 'A' }], edges: [] } },
      { worker: false }
    ).then(r => {
      result = r;
    });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toMatchObject({
      status: 'error',
      message:
        'The diagram could not be drawn: its code did not arrive within 20 seconds. Reload the page; if it happens again, check that the page can load its own script files.',
    });
  });
});
