// @vitest-environment happy-dom
import type { Scene } from '@drawsmith/core/svg';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Diagram, type DiagramHandle } from './diagram';
import { drawDiagram } from './draw';
import { SceneSvg } from './scene';

afterEach(cleanup);

const FLOW =
  'flowchart LR\n  a[Start] -->|go| b[End]\n  click b "https://example.com/b"';

async function scene(source: string): Promise<Scene> {
  const result = await drawDiagram({ source }, { worker: false });
  if (result?.status !== 'ok') throw new Error('not drawn');
  return result.scene;
}

async function drawn(container: HTMLElement): Promise<SVGSVGElement> {
  await waitFor(() =>
    expect(
      container.querySelector('[data-drawsmith-kind="node"]')
    ).not.toBeNull()
  );
  return container.querySelector('svg') as SVGSVGElement;
}

describe('SceneSvg', () => {
  it('draws every item as a group with its kind and id', async () => {
    const s = await scene('flowchart LR\n  a[Start] -->|go| b[End]');
    const { container } = render(<SceneSvg scene={s} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe(
      `${s.viewBox.x} ${s.viewBox.y} ${s.viewBox.w} ${s.viewBox.h}`
    );
    const groups = [...container.querySelectorAll('svg > g')];
    expect(groups.map(g => g.getAttribute('data-drawsmith-kind'))).toEqual(
      s.items.map(i => i.kind)
    );
    const a = container.querySelector(
      '[data-drawsmith-kind="node"][data-drawsmith-id="a"]'
    );
    expect(a?.textContent).toBe('Start');
    expect(a?.getAttribute('data-drawsmith-part')).toBe('node');
    const label = container.querySelector(
      '[data-drawsmith-part=edge-label] text'
    );
    expect(label?.textContent).toBe('go');
    // React spells attributes the way the scene does and writes them as SVG.
    const text = a?.querySelector('text');
    expect(text?.getAttribute('text-anchor')).toBe('middle');
    expect(text?.getAttribute('font-size')).toBeTruthy();
    expect(container.querySelector('path[stroke-width]')).not.toBeNull();
  });

  it('wraps a node with a safe link in an anchor, and no other', async () => {
    const built = await scene('flowchart LR\n  a --> b --> c');
    const links = new Map([
      ['a', 'https://example.com/a'],
      ['b', 'javascript:alert(1)'],
    ]);
    const s = {
      ...built,
      items: built.items.map(i => {
        const href = i.part === 'node' && i.id ? links.get(i.id) : undefined;
        return href === undefined ? i : { ...i, href };
      }),
    };
    const { container } = render(<SceneSvg scene={s} />);
    const anchors = [...container.querySelectorAll('a')];
    expect(anchors.map(a => a.getAttribute('href'))).toEqual([
      'https://example.com/a',
    ]);
    const group = anchors[0]?.closest('[data-drawsmith-kind]');
    expect(group?.getAttribute('data-drawsmith-id')).toBe('a');
    // The link is the group's one child, so a stylesheet finds it there.
    expect(anchors[0]?.parentElement).toBe(group);
    expect(group?.children).toHaveLength(1);
  });

  it('draws the same picture with nothing to follow when told to', async () => {
    const built = await scene('flowchart LR\n  a --> b');
    const s = {
      ...built,
      items: built.items.map(i =>
        i.id === 'a' ? { ...i, href: 'https://example.com/a' } : i
      ),
    };
    const { container } = render(<SceneSvg scene={s} withLinks={false} />);
    expect(container.querySelector('a')).toBeNull();
    const a = container.querySelector('[data-drawsmith-id="a"]');
    expect(a?.textContent).toBe('a');
    expect(a?.getAttribute('style')).toBeNull();
  });
});

describe('Diagram', () => {
  it('draws Mermaid text', async () => {
    const { container } = render(<Diagram source={FLOW} worker={false} />);
    expect(
      container.firstElementChild?.getAttribute('data-drawsmith-status')
    ).toBe('loading');
    const svg = await drawn(container);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('role')).toBe('figure');
    expect(root.getAttribute('aria-label')).toBe('Flowchart');
    expect(svg.getAttribute('role')).toBe('group');
    expect(
      container.querySelectorAll('[data-drawsmith-kind="node"]')
    ).toHaveLength(2);
    // The viewport's transform is on the group around the items.
    expect(svg.querySelector(':scope > g')?.getAttribute('transform')).toMatch(
      /^translate\(/
    );
  });

  it('tells the host about node and edge clicks', async () => {
    const onNodeClick = vi.fn();
    const onEdgeClick = vi.fn();
    const { container } = render(
      <Diagram
        source={FLOW}
        worker={false}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
      />
    );
    await drawn(container);
    const text = container.querySelector(
      '[data-drawsmith-id="a"] text'
    ) as Element;
    fireEvent.click(text);
    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0]?.[0]).toBe('a');
    expect(onNodeClick.mock.calls[0]?.[1]).toMatchObject({
      id: 'a',
      label: 'Start',
    });
    fireEvent.click(
      container.querySelector('[data-drawsmith-kind="edge"] path') as Element
    );
    expect(onEdgeClick).toHaveBeenCalledTimes(1);
    expect(onEdgeClick.mock.calls[0]?.[1]).toMatchObject({
      from: 'a',
      to: 'b',
    });
    fireEvent.click(
      container.querySelector(
        '[data-drawsmith-kind="background"] path'
      ) as Element
    );
    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onEdgeClick).toHaveBeenCalledTimes(1);
  });

  it('names a node that is a button with its text as it reads, over two lines', async () => {
    const { container } = render(
      <Diagram
        doc={{
          version: 1,
          nodes: [
            {
              id: 'a',
              label: 'Send the customer a link to reset their password',
            },
            { id: 'b', label: 'Two words\nover lines' },
            { id: 'c', label: 'One line' },
            // Too long for a line, so it is broken inside the word.
            { id: 'd', label: 'A supercalifragilisticexpialidociousword here' },
          ],
          edges: [],
        }}
        worker={false}
        onNodeClick={() => {}}
      />
    );
    await drawn(container);
    for (const id of ['a', 'b', 'd']) {
      const button = container.querySelector(
        `[data-drawsmith-id="${id}"][role="button"]`
      ) as Element;
      expect(button.querySelectorAll('text').length).toBeGreaterThan(1);
      // The text nodes joined as they stand, as a checker reads what is
      // shown, with runs of spaces made one.
      const shown = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
      expect(button.getAttribute('aria-label')).toContain(shown);
    }
    // A label of one line is written as it was, with nothing round it.
    const one = container.querySelector(
      '[data-drawsmith-id="c"][role="button"]'
    ) as Element;
    expect(one.textContent).toBe('One line');
  });

  it('names a node with a link by its text as it reads, a broken word whole', async () => {
    const { container } = render(
      <Diagram
        doc={{
          version: 1,
          nodes: [
            {
              id: 'd',
              label: 'A supercalifragilisticexpialidociousword here',
              link: 'https://example.com/d',
            },
          ],
          edges: [],
        }}
        worker={false}
      />
    );
    await drawn(container);
    const a = container.querySelector('[data-drawsmith-id="d"] a') as Element;
    expect(a.querySelectorAll('text').length).toBeGreaterThan(1);
    const shown = (a.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(shown).toBe('A supercalifragilisticexpialidociousword here');
    expect(a.getAttribute('aria-label')).toContain(shown);
  });

  it('does not click a node at the end of a pan', async () => {
    const onNodeClick = vi.fn();
    const { container } = render(
      <Diagram source={FLOW} worker={false} onNodeClick={onNodeClick} />
    );
    await drawn(container);
    const text = container.querySelector(
      '[data-drawsmith-id="a"] text'
    ) as Element;
    const at = { clientX: 50, clientY: 50, pointerId: 1, button: 0 };
    fireEvent.pointerDown(text, { ...at, pointerType: 'mouse' });
    fireEvent.pointerMove(window, {
      ...at,
      clientX: 90,
      clientY: 70,
      pointerType: 'mouse',
    });
    fireEvent.pointerUp(window, {
      ...at,
      clientX: 90,
      clientY: 70,
      pointerType: 'mouse',
    });
    fireEvent.click(text);
    expect(onNodeClick).not.toHaveBeenCalled();
    // The guard lasts one task: the next plain click goes through.
    await new Promise(r => setTimeout(r, 10));
    fireEvent.click(text);
    expect(onNodeClick).toHaveBeenCalledTimes(1);
  });

  it('draws a node link as a real link', async () => {
    const { container } = render(<Diagram source={FLOW} worker={false} />);
    await drawn(container);
    const anchor = container.querySelector('[data-drawsmith-id="b"] a');
    expect(anchor?.getAttribute('href')).toBe('https://example.com/b');
  });

  it('shows quiet states, and the host replaces them', async () => {
    const pie = 'pie title Pets\n  "Dogs" : 3';
    const view = render(<Diagram source={pie} worker={false} />);
    await waitFor(() =>
      expect(view.container.textContent).toContain(
        "Pie charts can't be drawn here yet"
      )
    );
    expect(view.container.querySelector('pre')?.textContent).toBe(pie);
    view.rerender(
      <Diagram
        source={pie}
        worker={false}
        renderUnsupported={s => <p id='mine'>{`${s.type}: ${s.source}`}</p>}
      />
    );
    expect(view.container.querySelector('#mine')?.textContent).toBe(
      `pie: ${pie}`
    );

    view.rerender(
      <Diagram source='' worker={false} renderEmpty={() => 'nothing'} />
    );
    await waitFor(() => expect(view.container.textContent).toBe('nothing'));

    view.rerender(
      <Diagram
        doc='{oops'
        worker={false}
        renderError={s => <span id='err'>{s.message}</span>}
      />
    );
    await waitFor(() =>
      expect(view.container.querySelector('#err')?.textContent).toMatch(/JSON/)
    );
  });

  it('scopes its colours when asked to, and inherits them otherwise', async () => {
    const view = render(<Diagram source={FLOW} worker={false} />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.hasAttribute('data-drawsmith-mode')).toBe(false);
    view.rerender(<Diagram source={FLOW} worker={false} colors='dark' />);
    expect(root.getAttribute('data-drawsmith-mode')).toBe('dark');
    view.rerender(<Diagram source={FLOW} worker={false} colors='system' />);
    expect(['light', 'dark']).toContain(
      root.getAttribute('data-drawsmith-mode')
    );
  });

  it('reports its state and takes view commands from a ref', async () => {
    const ref = createRef<DiagramHandle>();
    const onStateChange = vi.fn();
    const { container } = render(
      <Diagram
        ref={ref}
        source={FLOW}
        worker={false}
        onStateChange={onStateChange}
      />
    );
    expect(ref.current?.getViewport()).toBeNull();
    await drawn(container);
    // The state is reported from an effect that runs after the drawing is
    // in the page, so it may arrive a moment later.
    await waitFor(() =>
      expect(onStateChange.mock.calls.at(-1)?.[0].status).toBe('ok')
    );
    const before = ref.current?.getViewport()?.zoom ?? 0;
    act(() => ref.current?.zoomTo(before * 2));
    await new Promise(r => setTimeout(r, 300));
    expect(ref.current?.getViewport()?.zoom).toBeCloseTo(before * 2);
    act(() => {
      ref.current?.zoomIn();
      ref.current?.zoomOut();
      ref.current?.fit();
      ref.current?.reset();
    });
  });

  it('draws a still picture with no viewport', async () => {
    const { container } = render(
      <Diagram source={FLOW} worker={false} interactive={false} />
    );
    const svg = await drawn(container);
    expect(svg.getAttribute('viewBox')).toBeTruthy();
    expect(svg.hasAttribute('tabindex')).toBe(false);
  });
});

describe('Diagram by keyboard', () => {
  const ARCH = [
    'flowchart LR',
    '  a[Start] --> b{Ok?}',
    '  b -->|yes| c[Ship]',
    '  b -->|no| d[Fix]',
    '  d --> b',
  ].join('\n');

  function focused(): string | null {
    return document.activeElement?.getAttribute('data-drawsmith-focus') ?? null;
  }

  it('is one tab stop, with each node named for a screen reader', async () => {
    const { container } = render(<Diagram source={ARCH} worker={false} />);
    await drawn(container);
    const stops = container.querySelectorAll('[tabindex="0"]');
    expect(stops).toHaveLength(1);
    expect(stops[0]?.getAttribute('data-drawsmith-focus')).toBe('a');
    expect(
      container.querySelectorAll('[tabindex="-1"][data-drawsmith-focus]')
    ).toHaveLength(3);
    expect(
      container
        .querySelector('[data-drawsmith-focus="b"]')
        ?.getAttribute('aria-label')
    ).toBe(
      'Ok? Leads to Ship (labelled “yes”) and Fix (labelled “no”). From Start and Fix. 2 of 4.'
    );
    // Edges and the background are left to the description.
    expect(
      container
        .querySelector('[data-drawsmith-kind="edge"]')
        ?.getAttribute('aria-hidden')
    ).toBe('true');
    const root = container.firstElementChild as HTMLElement;
    const desc = document.getElementById(
      root.getAttribute('aria-describedby') ?? ''
    );
    expect(desc?.textContent).toContain('Start leads to Ok?');
  });

  it('walks the nodes in reading order and along edges', async () => {
    const { container } = render(<Diagram source={ARCH} worker={false} />);
    const svg = await drawn(container);
    const key = (k: string, shiftKey = false) =>
      fireEvent.keyDown(document.activeElement ?? svg, { key: k, shiftKey });
    (
      container.querySelector('[data-drawsmith-focus="a"]') as SVGElement
    ).focus();
    key('ArrowDown');
    expect(focused()).toBe('b');
    key('End');
    expect(focused()).toBe('d');
    key('Home');
    expect(focused()).toBe('a');
    // Right follows an edge; from a branch, the next Right takes the next
    // edge after coming back.
    key('ArrowRight');
    expect(focused()).toBe('b');
    key('ArrowRight');
    expect(focused()).toBe('c');
    key('ArrowLeft');
    expect(focused()).toBe('b');
    key('ArrowRight');
    expect(focused()).toBe('d');
    key('ArrowLeft');
    key('ArrowLeft');
    expect(focused()).toBe('a');
    // The roving tab stop follows the focus.
    expect(
      container
        .querySelector('[tabindex="0"]')
        ?.getAttribute('data-drawsmith-focus')
    ).toBe('a');
  });

  it('activates a node with Enter and Space', async () => {
    const onNodeClick = vi.fn();
    const { container } = render(
      <Diagram source={ARCH} worker={false} onNodeClick={onNodeClick} />
    );
    await drawn(container);
    const b = container.querySelector(
      '[data-drawsmith-focus="b"]'
    ) as SVGElement;
    expect(b.getAttribute('role')).toBe('button');
    b.focus();
    fireEvent.keyDown(b, { key: 'Enter' });
    fireEvent.keyDown(b, { key: ' ' });
    expect(onNodeClick).toHaveBeenCalledTimes(2);
    expect(onNodeClick.mock.calls[0]?.[0]).toBe('b');
  });

  it('puts a node link in the tab order instead of its group', async () => {
    const { container } = render(<Diagram source={FLOW} worker={false} />);
    await drawn(container);
    const link = container.querySelector('[data-drawsmith-id="b"] a');
    expect(link?.getAttribute('data-drawsmith-focus')).toBe('b');
    expect(link?.getAttribute('aria-label')).toContain('End');
  });

  it('moves focus from the handle', async () => {
    const ref = createRef<DiagramHandle>();
    const { container } = render(
      <Diagram ref={ref} source={ARCH} worker={false} />
    );
    await drawn(container);
    act(() => {
      expect(ref.current?.focusNode('c')).toBe(true);
    });
    expect(focused()).toBe('c');
    expect(ref.current?.focusNode('nope')).toBe(false);
  });
});

describe('Diagram with text still arriving', () => {
  it('keeps its description until the text is complete, then says so once', async () => {
    const lines = [
      'flowchart LR',
      '  a[Start] --> b[Check]',
      '  b --> c[Done]',
    ];
    const at = (k: number) => `${lines.slice(0, k).join('\n')}\n`;
    const { container, rerender } = render(
      <Diagram source={at(2)} streaming worker={false} />
    );
    await drawn(container);
    const root = container.querySelector('.drawsmith-view') as HTMLElement;
    const describedBy = () =>
      document.getElementById(root.getAttribute('aria-describedby') ?? '')
        ?.textContent ?? '';
    const status = () =>
      container.querySelector('.drawsmith-view > [role="status"]')?.textContent;
    expect(describedBy()).toContain('still being drawn');
    expect(root.getAttribute('aria-busy')).toBe('true');
    rerender(<Diagram source={at(3)} streaming worker={false} />);
    await waitFor(() =>
      expect(container.querySelector('[data-drawsmith-id="c"]')).not.toBeNull()
    );
    expect(describedBy()).toContain('still being drawn');
    expect(status()).toBe('');
    rerender(<Diagram source={at(3)} streaming={false} worker={false} />);
    await waitFor(() => expect(status()).toContain('Diagram complete.'));
    expect(describedBy()).not.toContain('still being drawn');
    expect(root.hasAttribute('aria-busy')).toBe(false);
  });

  it('lays out afresh through its handle', async () => {
    const ref = createRef<DiagramHandle>();
    const source = 'flowchart LR\n  a --> b\n';
    const { container } = render(
      <Diagram ref={ref} source={source} worker={false} />
    );
    await drawn(container);
    act(() => ref.current?.relayout());
    await waitFor(() =>
      expect(
        container.querySelector('.drawsmith-view')?.hasAttribute('aria-busy')
      ).toBe(false)
    );
    expect(container.querySelector('[data-drawsmith-id="b"]')).not.toBeNull();
  });
});
