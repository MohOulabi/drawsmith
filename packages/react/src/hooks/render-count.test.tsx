// @vitest-environment happy-dom
import { createDiagramStore, moveBy, relabel } from '@drawsmith/core/edit';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Root } from '../parts/root';
import { row } from './test-root';
import { useDiagram, useNode } from './use-diagram';
import { useHistory } from './use-history';
import { useSelection } from './use-selection';
import { useStyle } from './use-style';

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
  const { version } = useDiagram();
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
    <Root store={store}>
      {IDS.map(id => (
        <NodeView key={id} id={id} />
      ))}
      <SelectionView />
      <DocView />
      <HistoryView />
      <StyleView />
    </Root>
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
