// @vitest-environment happy-dom

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/theme';
import { act } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from '../canvas/canvas';
import { Diagram } from '../diagram/diagram';
import { prepareDiagram, ServerDiagram } from './server';

const FLOW = 'flowchart LR\n  a[Start] -->|go| b{Ok?}\n  b --> c[Done]';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('hydrating a drawing made on a server', () => {
  it('hydrates without a warning and without drawing again', async () => {
    const prepared = await prepareDiagram({ source: FLOW });
    const html = renderToString(<Diagram source={FLOW} prepared={prepared} />);
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const items = container.querySelector('svg')?.innerHTML;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const states: string[] = [];
    await act(async () => {
      hydrateRoot(
        container,
        <Diagram
          source={FLOW}
          prepared={prepared}
          onStateChange={s => states.push(`${s.status}:${s.pending}`)}
        />,
        { onRecoverableError: e => console.error(e) }
      );
    });
    await new Promise(r => setTimeout(r, 50));
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    // Drawn from the first render on, never loading or pending.
    expect(states).toEqual(['ok:false']);
    // Once live, the viewport moves the drawing with a transform; the
    // items themselves are the ones the server wrote.
    const svg = container.querySelector('svg');
    expect(svg?.hasAttribute('viewBox')).toBe(false);
    expect(svg?.querySelector(':scope > g')?.getAttribute('transform')).toMatch(
      /^translate/
    );
    expect(items).toContain('data-drawsmith-id="a"');
  });

  it('hydrates marks the server wrote, with the theme that styles them', async () => {
    const theme = createTheme({
      marks: { running: { color: 'indigo', strokeWidth: 2.5 } },
    });
    const marks = { a: 'running', b: 'unstyled' };
    const prepared = await prepareDiagram({ source: FLOW }, { theme });
    expect(prepared.themeCss?.css).toContain(
      '[data-drawsmith-mark~="running"] [data-drawsmith-piece~="outline"]{stroke:var(--drawsmith-indigo);stroke-width:2.5}'
    );
    const html = renderToString(
      <Diagram source={FLOW} prepared={prepared} theme={theme} marks={marks} />
    );
    expect(html).toContain('data-drawsmith-mark="running"');
    expect(html).toContain('data-drawsmith-mark="unstyled"');
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(
        container,
        <Diagram
          source={FLOW}
          prepared={prepared}
          theme={theme}
          marks={marks}
        />,
        { onRecoverableError: e => console.error(e) }
      );
    });
    await new Promise(r => setTimeout(r, 50));
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    expect(
      container
        .querySelector('[data-drawsmith-id="a"]')
        ?.getAttribute('data-drawsmith-mark')
    ).toBe('running');
  });

  it('sends the marks ServerDiagram is given to the browser', async () => {
    const element = await ServerDiagram({
      source: FLOW,
      marks: { a: 'running' },
    });
    expect((element.props as { marks?: unknown }).marks).toEqual({
      a: 'running',
    });
  });

  it('hydrates system colours and a mismatch is noticed', async () => {
    const prepared = await prepareDiagram(
      { source: FLOW },
      { colors: 'system' }
    );
    const html = renderToString(
      <Diagram source={FLOW} prepared={prepared} colors='system' />
    );
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(
        container,
        <Diagram source={FLOW} prepared={prepared} colors='system' />,
        { onRecoverableError: e => console.error(e) }
      );
    });
    expect(errors).not.toHaveBeenCalled();
    // The same check does catch a real difference: another title.
    const other = document.createElement('div');
    other.innerHTML = html;
    document.body.append(other);
    await act(async () => {
      hydrateRoot(
        other,
        <Diagram
          source={FLOW}
          prepared={prepared}
          colors='system'
          title='Other'
        />,
        { onRecoverableError: e => console.error(e) }
      );
    });
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });

  describe("a root that follows the reader's system setting", () => {
    /** A reader whose system prefers dark. */
    function darkReader(): () => void {
      const spy = vi.spyOn(window, 'matchMedia').mockImplementation(
        query =>
          ({
            matches: query.includes('dark'),
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
          }) as unknown as MediaQueryList
      );
      return () => spy.mockRestore();
    }

    /** The markup a server writes for `element`, hydrated with no warning;
     *  the root's mode before and after. */
    async function hydrated(
      element: () => ReactElement
    ): Promise<{ html: string; before: string | null; after: string | null }> {
      const html = renderToString(element());
      const container = document.createElement('div');
      container.innerHTML = html;
      document.body.append(container);
      const root = container.firstElementChild as HTMLElement;
      const before = root.getAttribute('data-drawsmith-mode');
      const undo = darkReader();
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      await act(async () => {
        hydrateRoot(container, element(), {
          onRecoverableError: e => console.error(e),
        });
      });
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
      undo();
      return { html, before, after: root.getAttribute('data-drawsmith-mode') };
    }

    it('is said as system by a plain Diagram until live, then as the mode', async () => {
      const seen = await hydrated(() => (
        <Diagram source={FLOW} colors='system' worker={false} />
      ));
      expect(seen.before).toBe('system');
      expect(seen.after).toBe('dark');
    });

    it('is said as system by a prepared Diagram and by ServerDiagram', async () => {
      const prepared = await prepareDiagram(
        { source: FLOW },
        { colors: 'system' }
      );
      const seen = await hydrated(() => (
        <Diagram source={FLOW} prepared={prepared} colors='system' />
      ));
      expect(seen.before).toBe('system');
      expect(seen.after).toBe('dark');
      const server = renderToString(
        await ServerDiagram({ source: FLOW, colors: 'system' })
      );
      expect(server).toContain('data-drawsmith-mode="system"');
    });

    it("is said as system by a Canvas on a server, whose own theme answers it in the reader's mode", async () => {
      const doc: DiagramDoc = {
        version: 1,
        nodes: [{ id: 'a', label: 'A' }],
        edges: [],
      };
      const theme = createTheme({ dark: { palette: { teal: '#eeeeee' } } });
      const html = renderToString(
        <Canvas
          store={createDiagramStore({ doc })}
          colors='system'
          theme={theme}
        />
      );
      expect(html).toContain('data-drawsmith-mode="system"');
      expect(html).toContain(
        '@media (prefers-color-scheme:dark){[data-drawsmith-theme='
      );
      const container = document.createElement('div');
      document.body.append(container);
      const undo = darkReader();
      await act(async () => {
        createRoot(container).render(
          <Canvas
            store={createDiagramStore({ doc })}
            colors='system'
            theme={theme}
          />
        );
      });
      undo();
      expect(
        container.firstElementChild?.getAttribute('data-drawsmith-mode')
      ).toBe('dark');
    });

    it('gives the other modes the markup they had', async () => {
      for (const colors of ['page', 'light', 'dark'] as const) {
        const html = renderToString(
          <Diagram source={FLOW} colors={colors} worker={false} />
        );
        expect(html).not.toContain('"system"');
        if (colors === 'page')
          expect(html).not.toContain('data-drawsmith-mode');
        else expect(html).toContain(`data-drawsmith-mode="${colors}"`);
      }
    });
  });
});
