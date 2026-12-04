// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiagramResult } from './draw';

/* Markup a server sent while the first drawing is still to be made, on a
   page whose script never runs (a dev server that refused its own
   scripts): nothing can end the wait, so the markup says why after a
   while. The chain is held, so the diagram stays loading. */

vi.mock('./draw', async original => ({
  ...(await original<typeof import('./draw')>()),
  drawDiagram: () => new Promise<DiagramResult | null>(() => {}),
}));

const { Diagram } = await import('./diagram');

const SOURCE = 'flowchart LR\n  a --> b';

afterEach(cleanup);

describe('a diagram whose page never runs its script', () => {
  it('says so in its server markup, after the time its parts are given', () => {
    const html = renderToString(<Diagram source={SOURCE} />);
    expect(html).toContain('data-drawsmith-status="loading"');
    expect(html).toContain('data-drawsmith-stalled=""');
    expect(html).toContain('this page&#x27;s script has not');
    expect(html).toContain('visibility:hidden');
    expect(html).toContain('animation:drawsmith-stalled 0s 20s forwards');
    expect(html).toContain(
      '@keyframes drawsmith-stalled{to{visibility:visible}}'
    );
  });

  it('takes the words out once the script runs, before they are seen', () => {
    const { container } = render(<Diagram source={SOURCE} />);
    const view = container.querySelector('.drawsmith-view');
    expect(view?.getAttribute('data-drawsmith-status')).toBe('loading');
    expect(container.querySelector('[data-drawsmith-stalled]')).toBeNull();
  });

  it("leaves a host's own loading view as it is", () => {
    const html = renderToString(
      <Diagram source={SOURCE} renderLoading={() => <p>Wait</p>} />
    );
    expect(html).toContain('<p>Wait</p>');
    expect(html).not.toContain('data-drawsmith-stalled');
  });
});
