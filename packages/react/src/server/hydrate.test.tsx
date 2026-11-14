// @vitest-environment happy-dom

import { createTheme } from '@drawsmith/core/svg';
import { act } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
          label='Other'
        />,
        { onRecoverableError: e => console.error(e) }
      );
    });
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });
});
