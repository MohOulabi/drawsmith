// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { renderSvg, type Scene } from '@drawsmith/core/svg';
import { createTheme } from '@drawsmith/core/theme';
import type { MarkStore } from '@drawsmith/dom';
import type { EditorSession } from '@drawsmith/dom/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createRef, type ReactNode, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderNode } from '../diagram/content';
import { useMark, useMarks } from '../hooks';
import { EditorRoot } from '../parts';
import { Canvas, type CanvasHandle } from './canvas';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const SIZES = [
  ['clientWidth', 1000],
  ['clientHeight', 800],
  ['clientLeft', 0],
  ['clientTop', 0],
] as const;

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1000,
    bottom: 800,
    width: 1000,
    height: 800,
    toJSON: () => ({}),
  } as DOMRect);
  for (const [key, value] of SIZES)
    Object.defineProperty(Element.prototype, key, {
      configurable: true,
      get: () => value,
    });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const [key] of SIZES)
    delete (Element.prototype as unknown as Record<string, unknown>)[key];
});

function markOf(root: ParentNode, id: string): string | null | undefined {
  return root
    .querySelector(`svg [data-drawsmith-id="${id}"]`)
    ?.getAttribute('data-drawsmith-mark');
}

let store: MarkStore | null = null;
const chips: string[] = [];

function Grab(): ReactNode {
  const marks = useMarks();
  useEffect(() => {
    store = marks;
  }, [marks]);
  return null;
}

function Chip(): ReactNode {
  const mark = useMark('b');
  chips.push(mark ?? '-');
  return null;
}

describe('marks in the editor', () => {
  it('draws the root’s marks, changed through useMarks without a new scene', async () => {
    const renderNode: RenderNode = (n, state) => (
      <span data-card={n.id}>{state.mark ?? 'idle'}</span>
    );
    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <EditorRoot defaultDoc={DOC} marks={{ a: 'running' }}>
        <Canvas ref={ref} renderNode={renderNode} />
        <Grab />
        <Chip />
      </EditorRoot>
    );
    await waitFor(() =>
      expect(container.querySelectorAll('[data-card]').length).toBe(2)
    );
    const editor = ref.current?.getSession() as EditorSession;
    expect(markOf(container, 'a')).toBe('running');
    expect(editor.marks.all()).toEqual({ a: 'running' });
    const scene = editor.getScene();
    act(() => (store as unknown as MarkStore).update({ b: 'failed' }));
    expect(markOf(container, 'b')).toBe('failed');
    expect(container.querySelector('[data-card="b"]')?.textContent).toBe(
      'failed'
    );
    expect(editor.getScene()).toBe(scene);
    expect(chips.at(-1)).toBe('failed');
    // Marks are not part of the document.
    expect(JSON.stringify(editor.store.getState().doc)).not.toContain('failed');
    act(() => editor.setMarks({}));
    expect(markOf(container, 'a')).toBe(null);
    expect(chips.at(-1)).toBe('-');
  });

  it('gives an export the scene with its marks drawn in, in the theme', async () => {
    const theme = createTheme({
      marks: { flowing: { color: 'teal', strokeWidth: 2.5, dash: true } },
    });
    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <EditorRoot defaultDoc={DOC} theme={theme}>
        <Canvas ref={ref} marks={{ ab: 'flowing' }} />
      </EditorRoot>
    );
    await waitFor(() => expect(markOf(container, 'ab')).toBe('flowing'));
    const editor = ref.current?.getSession() as EditorSession;
    const drawn = (scene: Scene | null): string => {
      if (!scene) throw new Error('nothing drawn');
      return renderSvg(scene);
    };
    const plain = drawn(editor.getScene());
    const marked = drawn(editor.getMarkedScene());
    expect(plain).not.toContain('stroke-width="2.5"');
    expect(marked).toContain('stroke="var(--drawsmith-teal)"');
    expect(marked).toContain('stroke-width="2.5"');
    // The live view draws the same values from the theme's stylesheet.
    expect(container.innerHTML).toContain(
      '[data-drawsmith-mark~="flowing"] [data-drawsmith-piece~="line"]{stroke:var(--drawsmith-teal);stroke-width:2.5;stroke-dasharray:4 4}'
    );
    act(() => editor.setMarks({}));
    expect(drawn(editor.getMarkedScene())).toBe(plain);
  });

  it('keeps marks while the scene is drawn again', async () => {
    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <EditorRoot defaultDoc={DOC}>
        <Canvas ref={ref} marks={{ ab: 'flowing' }} />
      </EditorRoot>
    );
    await waitFor(() => expect(markOf(container, 'ab')).toBe('flowing'));
    const editor = ref.current?.getSession() as EditorSession;
    act(() => {
      editor.store.run(
        (_ctx, args: { label: string }) => ({
          ops: [{ op: 'update', id: 'a', set: { label: args.label } }],
        }),
        { label: 'Renamed' }
      );
    });
    await waitFor(() => expect(container.textContent).toContain('Renamed'));
    expect(markOf(container, 'ab')).toBe('flowing');
  });
});
