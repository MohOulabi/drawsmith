// @vitest-environment happy-dom
import {
  type DiagramDoc,
  describeDoc,
  type Geometry,
  shapeRegistry,
} from '@drawsmith/core';
import {
  buildScene,
  measure,
  renderSvg,
  type Scene,
} from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { createMarks, isMark } from '@drawsmith/dom';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RenderNode } from './content';
import { Diagram } from './diagram';
import { inputFingerprint } from './input-key';
import type { PreparedDiagram } from './use-diagram-scene';

afterEach(cleanup);

/** Three nodes in a row joined by edges, placed by hand. */
function row(): {
  doc: DiagramDoc;
  prepared: PreparedDiagram;
  scene: Scene;
} {
  const doc: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: ['a', 'b', 'c'].map(id => ({ id, label: id.toUpperCase() })),
    edges: [
      { id: 'ab', from: 'a', to: 'b', label: 'go' },
      { id: 'bc', from: 'b', to: 'c' },
    ],
  };
  const geometry: Geometry = {
    nodes: ['a', 'b', 'c'].map((id, i) => ({
      id,
      x: i * 200,
      y: 0,
      w: 120,
      h: 60,
    })),
    groups: [],
    edges: [
      {
        id: 'ab',
        points: [
          { x: 120, y: 30 },
          { x: 200, y: 30 },
        ],
        label: { x: 145, y: 20, w: 30, h: 20 },
      },
      {
        id: 'bc',
        points: [
          { x: 320, y: 30 },
          { x: 400, y: 30 },
        ],
      },
    ],
    bounds: { x: 0, y: 0, w: 520, h: 60 },
  };
  const shapes = shapeRegistry();
  const measured = measure(doc, {
    shapes,
    measurer: createTableMeasurer(DEFAULT_FACES),
  });
  const scene = buildScene(doc, measured, geometry, { shapes });
  return {
    doc,
    scene,
    prepared: {
      status: 'ok',
      scene,
      doc,
      geometry,
      description: describeDoc(doc),
      warnings: [],
      key: inputFingerprint(undefined, doc),
    },
  };
}

function marked(root: ParentNode, sel: string): (string | null)[] {
  return [...root.querySelectorAll(sel)].map(el =>
    el.getAttribute('data-drawsmith-mark')
  );
}

describe('createMarks', () => {
  it('keeps marks, tells only the listeners of what changed', () => {
    const marks = createMarks({ a: 'running' });
    const a = vi.fn();
    const b = vi.fn();
    const any = vi.fn();
    marks.subscribe('a', a);
    marks.subscribe('b', b);
    marks.listen(any);
    const first = marks.all();
    marks.update({ b: 'done' });
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
    expect(any).toHaveBeenCalledTimes(1);
    expect(marks.all()).toEqual({ a: 'running', b: 'done' });
    expect(marks.all()).not.toBe(first);
    expect(marks.all()).toBe(marks.all());
    // The same marks again change nothing and tell no one.
    marks.set({ a: 'running', b: 'done' });
    expect(any).toHaveBeenCalledTimes(1);
    marks.set({ b: 'done' });
    expect(a).toHaveBeenCalledTimes(1);
    expect(marks.get('a')).toBeUndefined();
    marks.update({ b: null });
    expect(marks.all()).toEqual({});
  });

  it('takes words of letters, digits and hyphens only, warning once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const ok of ['running', 'step-2 failed', 'a b c d e f g h'])
      expect(isMark(ok)).toBe(true);
    for (const bad of [
      '',
      ' x',
      'x ',
      'a  b',
      '"><b>',
      'a_b',
      'a b c d e f g h i',
    ])
      expect(isMark(bad)).toBe(false);
    const marks = createMarks({ a: '"><script>', b: 'ok', c: 'x;y' });
    expect(marks.all()).toEqual({ b: 'ok' });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('marks in a diagram', () => {
  it('reach the drawn groups and the content of the element, and nothing else', async () => {
    const { doc, prepared } = row();
    const marks = createMarks({ b: 'running', ab: 'flowing' });
    const calls: string[] = [];
    const renderNode: RenderNode = (node, state) => {
      calls.push(`${node.id}:${state.mark ?? '-'}`);
      return <span data-chip={state.mark ?? 'idle'}>{node.id}</span>;
    };
    const { container } = render(
      <Diagram
        doc={doc}
        prepared={prepared}
        marks={marks}
        renderNode={renderNode}
      />
    );
    await waitFor(() =>
      expect(container.querySelectorAll('[data-chip]').length).toBe(3)
    );
    expect(marked(container, 'svg [data-drawsmith-id="b"]')).toEqual([
      'running',
    ]);
    // The edge's line and its label both carry it.
    expect(marked(container, 'svg [data-drawsmith-id="ab"]')).toEqual([
      'flowing',
      'flowing',
    ]);
    expect(marked(container, 'svg [data-drawsmith-id="a"]')).toEqual([null]);
    const chip = () =>
      container.querySelector('.drawsmith-content [data-drawsmith-id="b"]');
    expect(chip()?.getAttribute('data-drawsmith-mark')).toBe('running');
    expect(
      chip()?.querySelector('[data-chip]')?.getAttribute('data-chip')
    ).toBe('running');
    calls.length = 0;
    const svgBefore = container.querySelector('svg [data-drawsmith-id="a"]');
    act(() => marks.update({ b: 'done', c: 'waiting' }));
    // Only the content of the elements whose mark changed is drawn again.
    expect(calls.sort()).toEqual(['b:done', 'c:waiting']);
    expect(marked(container, 'svg [data-drawsmith-id="b"]')).toEqual(['done']);
    expect(marked(container, 'svg [data-drawsmith-id="c"]')).toEqual([
      'waiting',
    ]);
    expect(
      chip()?.querySelector('[data-chip]')?.getAttribute('data-chip')
    ).toBe('done');
    expect(container.querySelector('svg [data-drawsmith-id="a"]')).toBe(
      svgBefore
    );
  });

  it('takes plain marks, writes them in the server markup, and never in the SVG string', () => {
    const { doc, prepared, scene } = row();
    const html = renderToString(
      <Diagram doc={doc} prepared={prepared} marks={{ a: 'running' }} />
    );
    expect(html.match(/data-drawsmith-mark="running"/g)?.length).toBe(1);
    const server = document.createElement('div');
    server.innerHTML = html;
    expect(marked(server, 'svg [data-drawsmith-id="a"]')).toEqual(['running']);
    // The pieces a mark's style reaches are named, never placed by order.
    expect(html).toContain('data-drawsmith-piece="outline"');
    expect(html).toContain('data-drawsmith-piece="line"');
    expect(renderSvg(scene)).not.toContain('data-drawsmith-mark');
    expect(renderSvg(scene)).not.toContain('data-drawsmith-piece');
    const { container, rerender } = render(
      <Diagram doc={doc} prepared={prepared} marks={{ a: 'running' }} />
    );
    expect(marked(container, 'svg [data-drawsmith-id="a"]')).toEqual([
      'running',
    ]);
    rerender(<Diagram doc={doc} prepared={prepared} marks={{ c: 'done' }} />);
    expect(marked(container, 'svg [data-drawsmith-id="a"]')).toEqual([null]);
    expect(marked(container, 'svg [data-drawsmith-id="c"]')).toEqual(['done']);
  });
});
