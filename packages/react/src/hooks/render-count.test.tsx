// @vitest-environment happy-dom
import { createDiagramStore, moveBy, relabel } from '@drawsmith/core/edit';
import type { EditorSession } from '@drawsmith/dom/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Canvas } from '../canvas';
import { EditorRoot } from '../parts/root';
import { row } from './test-root';
import { useDoc, useNode } from './use-diagram';
import { useEditorSession } from './use-editor';
import { useHistory } from './use-history';
import { useSelection } from './use-selection';
import { useStyle } from './use-style';
import { useViewport } from './use-viewport';

afterEach(cleanup);

const renders = new Map<string, number>();

function count(key: string): void {
  renders.set(key, (renders.get(key) ?? 0) + 1);
}

function NodeView(props: { id: string }) {
  const node = useNode(props.id);
  count(props.id);
  return <i>{node?.x}</i>;
}

function SelectionView() {
  const { ids } = useSelection();
  count('selection');
  return <b>{ids.length}</b>;
}

function DocView() {
  const { version } = useDoc();
  count('doc');
  return <u>{version}</u>;
}

function HistoryView() {
  const { canUndo } = useHistory();
  count('history');
  return <s>{String(canUndo)}</s>;
}

function StyleView() {
  const { values } = useStyle();
  count('style');
  return <em>{String(values.fill)}</em>;
}

const N = 200;
const IDS = Array.from({ length: N }, (_, i) => `n${i}`);

function setup() {
  const store = createDiagramStore({ doc: row(N) });
  render(
    <EditorRoot store={store}>
      {IDS.map(id => (
        <NodeView key={id} id={id} />
      ))}
      <SelectionView />
      <DocView />
      <HistoryView />
      <StyleView />
    </EditorRoot>
  );
  renders.clear();
  return store;
}

function changed(): string[] {
  return [...renders.keys()].sort();
}

describe('re-renders', () => {
  it('moving one of 200 nodes re-renders its useNode only', () => {
    const store = setup();
    act(() => {
      store.run(moveBy, { ids: ['n42'], by: { x: 5, y: 0 } });
    });
    // The document changed and undo became possible; nothing else did.
    expect(changed()).toEqual(['doc', 'history', 'n42']);
    expect(renders.get('n42')).toBe(1);
    renders.clear();
    act(() => {
      store.run(moveBy, { ids: ['n42'], by: { x: 5, y: 0 } });
    });
    expect(changed()).toEqual(['doc', 'n42']);
  });

  it('a selection change re-renders no useNode', () => {
    const store = setup();
    act(() => store.select(['n1', 'n2']));
    // The style panel now has a selection to show.
    expect(changed()).toEqual(['selection', 'style']);
    renders.clear();
    act(() => store.select(['n3', 'n4']));
    expect(changed()).toEqual(['selection']);
  });

  it('useSelection ignores document changes that keep the selection', () => {
    const store = setup();
    act(() => store.select(['n7']));
    renders.clear();
    act(() => {
      store.run(relabel, { id: 'n3', label: 'Other' });
    });
    expect(renders.get('selection')).toBeUndefined();
    expect(renders.get('n3')).toBe(1);
    expect(renders.get('n7')).toBeUndefined();
    // The selected node's style did not change either.
    expect(renders.get('style')).toBeUndefined();
  });
});

let editor: EditorSession | null = null;

function ZoomView() {
  const { zoom } = useViewport();
  editor = useEditorSession();
  count('zoom');
  return <i>{Math.round(zoom * 100)}%</i>;
}

describe('re-renders of the view', () => {
  it('a zoom readout re-renders when the zoom changes, never while the canvas is panned', async () => {
    const store = createDiagramStore({ doc: row(3) });
    const { container } = render(
      <EditorRoot store={store}>
        <ZoomView />
        <Canvas />
      </EditorRoot>
    );
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(3)
    );
    await waitFor(() => expect(editor).not.toBeNull());
    renders.clear();
    const x = editor?.viewport.get().x ?? 0;
    for (let i = 0; i < 10; i++) {
      act(() => editor?.viewport.panBy(15, 5));
      // The view is told at most once a frame.
      await act(() => new Promise(r => requestAnimationFrame(() => r(null))));
    }
    expect(editor?.viewport.get().x).toBe(x + 150);
    expect(renders.get('zoom')).toBeUndefined();
    act(() => editor?.viewport.zoomTo(2));
    await waitFor(() => expect(renders.get('zoom')).toBeGreaterThan(0));
  });
});
