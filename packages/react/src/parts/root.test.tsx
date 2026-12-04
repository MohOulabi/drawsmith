// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import {
  addNode,
  createDiagramStore,
  type DiagramStore,
  type OpsEvent,
} from '@drawsmith/core/edit';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { type ReactNode, StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as edit from '../edit';
import { useDiagramStore, useDoc, useSelection } from '../hooks';
import { doc, row } from '../hooks/test-root';
import { EditorRoot } from './root';

afterEach(cleanup);

/** Hands the store of the nearest EditorRoot to the test. */
function Probe(props: { onStore: (store: DiagramStore) => void }) {
  props.onStore(useDiagramStore());
  return null;
}

function Labels() {
  const { doc } = useDoc();
  return <p>{doc.nodes.map(n => n.label).join(',')}</p>;
}

/** A host that keeps the document and passes it back. With `listen`
 *  false it never takes the store's changes. */
function Host(props: {
  initial: unknown;
  listen?: boolean;
  onRender?: () => void;
  expose?: (set: (doc: unknown) => void) => void;
  children?: ReactNode;
}) {
  const [doc, setDoc] = useState<unknown>(props.initial);
  props.onRender?.();
  props.expose?.(setDoc);
  return (
    <EditorRoot
      doc={doc}
      {...(props.listen === false ? {} : { onChange: setDoc })}
    >
      {props.children}
    </EditorRoot>
  );
}

/** Collects the store it sits under and shows the selection. */
function Side(props: { stores: DiagramStore[] }) {
  const s = useDiagramStore();
  if (!props.stores.includes(s)) props.stores.push(s);
  const { ids } = useSelection();
  return <span>{ids.join(',')}</span>;
}

describe('EditorRoot', () => {
  it('makes its own store from defaultDoc, read through coerceDoc', () => {
    let store: DiagramStore | undefined;
    render(
      <EditorRoot
        defaultDoc={{ nodes: [{ id: 'a', label: 'A' }, { id: 'b' }] }}
      >
        <Probe onStore={s => (store = s)} />
        <Labels />
      </EditorRoot>
    );
    expect(store?.getState().doc).toEqual({
      version: 1,
      nodes: [{ id: 'a', label: 'A' }, { id: 'b' }],
      edges: [],
    });
  });

  it('starts from an empty document with nothing given', () => {
    const { result } = renderHook(() => useDoc(), { wrapper: EditorRoot });
    expect(result.current.doc).toEqual({ version: 1, nodes: [], edges: [] });
  });

  it('reads defaultDoc once and keeps the same store across renders', () => {
    const seen = new Set<DiagramStore>();
    const { rerender } = render(
      <EditorRoot defaultDoc={row(1)}>
        <Probe onStore={s => seen.add(s)} />
      </EditorRoot>
    );
    rerender(
      <EditorRoot defaultDoc={row(3)}>
        <Probe onStore={s => seen.add(s)} />
      </EditorRoot>
    );
    expect(seen.size).toBe(1);
    expect([...seen][0]?.getState().doc.nodes).toHaveLength(1);
  });

  it('uses a store the host passes', () => {
    const store = createDiagramStore({ doc: row(2) });
    let got: DiagramStore | undefined;
    render(
      <EditorRoot store={store}>
        <Probe onStore={s => (got = s)} />
      </EditorRoot>
    );
    expect(got).toBe(store);
  });

  it('reports ops, changes and selection changes', () => {
    const onOps = vi.fn();
    const onChange = vi.fn();
    const onSelectionChange = vi.fn();
    let store: DiagramStore | undefined;
    render(
      <EditorRoot
        defaultDoc={row(1)}
        onOps={onOps}
        onChange={onChange}
        onSelectionChange={onSelectionChange}
      >
        <Probe onStore={s => (store = s)} />
      </EditorRoot>
    );
    act(() => {
      store?.run(addNode, { node: { id: 'x' } });
    });
    expect(onOps).toHaveBeenCalledTimes(1);
    expect((onOps.mock.calls[0] as [OpsEvent])[0].source).toBe('user');
    expect(onChange).toHaveBeenCalledTimes(1);
    const [changed] = onChange.mock.calls[0] as [DiagramDoc];
    expect(changed.nodes.map(n => n.id)).toEqual(['n0', 'x']);
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange.mock.calls[0]?.[0].selection).toEqual(['x']);
  });

  it('calls the latest callbacks without subscribing again', () => {
    const store = createDiagramStore({ doc: row(1) });
    const subscribe = vi.spyOn(store, 'onOps');
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<EditorRoot store={store} onOps={first} />);
    rerender(<EditorRoot store={store} onOps={second} />);
    act(() => {
      store.run(addNode, {});
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);
  });

  it('stops reporting once unmounted', () => {
    const store = createDiagramStore({ doc: row(1) });
    const onOps = vi.fn();
    const { unmount } = render(<EditorRoot store={store} onOps={onOps} />);
    unmount();
    store.run(addNode, {});
    expect(onOps).not.toHaveBeenCalled();
  });

  describe('controlled', () => {
    it('takes back what it reported without a load or an undo step', () => {
      let store: DiagramStore | undefined;
      let renders = 0;
      render(
        <Host initial={row(2)} onRender={() => renders++}>
          <Probe onStore={s => (store = s)} />
        </Host>
      );
      const load = vi.spyOn(store as DiagramStore, 'load');
      renders = 0;
      act(() => {
        store?.run(addNode, { node: { id: 'x' } });
      });
      expect(load).not.toHaveBeenCalled();
      expect(renders).toBe(1);
      expect(store?.getState().canUndo).toBe(true);
      act(() => {
        store?.undo();
      });
      expect(store?.getState().canUndo).toBe(false);
      expect(store?.getState().doc.nodes).toHaveLength(2);
    });

    it('loads a document the host changed itself, read through coerceDoc', () => {
      let set: ((doc: unknown) => void) | undefined;
      const { container } = render(
        <Host initial={row(1)} expose={s => (set = s)}>
          <Labels />
        </Host>
      );
      expect(container.textContent).toBe('Node 0');
      act(() => set?.({ nodes: [{ id: 'q', label: 'Q' }], junk: 1 }));
      expect(container.textContent).toBe('Q');
    });

    it('ignores a new document object equal to the one shown', () => {
      let store: DiagramStore | undefined;
      let set: ((doc: unknown) => void) | undefined;
      render(
        <Host initial={row(2)} listen={false} expose={s => (set = s)}>
          <Probe onStore={s => (store = s)} />
        </Host>
      );
      act(() => {
        store?.run(addNode, { node: { id: 'x' } });
      });
      const load = vi.spyOn(store as DiagramStore, 'load');
      act(() => set?.(structuredClone(store?.getState().doc)));
      expect(load).not.toHaveBeenCalled();
      expect(store?.getState().canUndo).toBe(true);
    });
  });

  it('keeps two Roots on one page apart', () => {
    const stores: DiagramStore[] = [];
    const { container } = render(
      <>
        <EditorRoot defaultDoc={row(2)}>
          <Side stores={stores} />
        </EditorRoot>
        <EditorRoot defaultDoc={row(2)}>
          <Side stores={stores} />
        </EditorRoot>
      </>
    );
    expect(stores).toHaveLength(2);
    act(() => stores[0]?.select(['n1']));
    expect(container.textContent).toBe('n1');
    act(() => {
      stores[1]?.run(addNode, {});
    });
    expect(stores[0]?.getState().doc.nodes).toHaveLength(2);
    expect(stores[1]?.getState().doc.nodes).toHaveLength(3);
  });

  it('works under StrictMode: one store, one subscription each', () => {
    const seen = new Set<DiagramStore>();
    const onOps = vi.fn();
    const onChange = vi.fn();
    const { container } = render(
      <StrictMode>
        <EditorRoot defaultDoc={row(1)} onOps={onOps} onChange={onChange}>
          <Probe onStore={s => seen.add(s)} />
          <Labels />
        </EditorRoot>
      </StrictMode>
    );
    expect(seen.size).toBe(1);
    const store = [...seen][0] as DiagramStore;
    act(() => {
      store.run(addNode, { node: { id: 'x', label: 'X' } });
    });
    // Effects run, are cleaned up and run again: still one call each.
    expect(onOps).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(container.textContent).toBe('Node 0,X');
  });

  it('works controlled under StrictMode', () => {
    let store: DiagramStore | undefined;
    const { container } = render(
      <StrictMode>
        <Host initial={row(1)}>
          <Probe onStore={s => (store = s)} />
          <Labels />
        </Host>
      </StrictMode>
    );
    const load = vi.spyOn(store as DiagramStore, 'load');
    act(() => {
      store?.run(addNode, { node: { id: 'x', label: 'X' } });
    });
    expect(container.textContent).toBe('Node 0,X');
    act(() => {
      store?.undo();
    });
    expect(load).not.toHaveBeenCalled();
    expect(container.textContent).toBe('Node 0');
  });

  it('names the hook a host called outside an EditorRoot, and the fix', () => {
    /* Every hook the editing entry exports, each called as a host would
       call it in the component that renders EditorRoot. The arguments
       are whatever the hook needs to reach its first line. */
    const args: Record<string, unknown[]> = {
      useAnchor: [{}],
      useBox: ['a'],
      useBoxes: [['a']],
      useCommand: ['group'],
      useEdge: ['a'],
      useGroup: ['a'],
      useKeyAction: ['a', () => {}],
      useMark: ['a'],
      useNode: ['a'],
      useAction: ['undo'],
    };
    /* Hooks that work with no EditorRoot round them, each with why. */
    const free: Record<string, string> = {
      useLabels: 'the English defaults, for a control drawn anywhere',
      useThemeScope: 'a theme scope is only the theme, read by a canvas',
    };
    const hooks = Object.entries(edit).filter(
      ([name, value]) => /^use[A-Z]/.test(name) && typeof value === 'function'
    ) as [string, (...a: unknown[]) => unknown][];
    expect(hooks.length).toBeGreaterThan(40);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const wrong: string[] = [];
    for (const [name, hook] of hooks) {
      if (name in free) continue;
      let message = '';
      try {
        renderHook(() => hook(...(args[name] ?? [])));
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      if (
        message !==
        `${name} was called outside an EditorRoot: call it in a component inside EditorRoot. The component that renders EditorRoot is outside it, so move the call into a child.`
      )
        wrong.push(`${name}: ${message || 'no error'}`);
    }
    quiet.mockRestore();
    expect(wrong).toEqual([]);
  });

  it('reads an invalid document as a valid one', () => {
    const { result } = renderHook(() => useDoc(), {
      wrapper: ({ children }) => (
        <EditorRoot defaultDoc={'not a document'}>{children}</EditorRoot>
      ),
    });
    expect(result.current.doc).toEqual(doc());
  });
});
