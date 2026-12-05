// @vitest-environment happy-dom
import { setLocked } from '@drawsmith/core/edit';
import { attachClipboard } from '@drawsmith/dom/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { row, withStore } from './test-root';
import { useClipboard } from './use-clipboard';

afterEach(cleanup);

let written: string[] = [];
let refuse = false;

beforeEach(() => {
  written = [];
  refuse = false;
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: {
      writeText: (text: string) => {
        if (refuse) return Promise.reject(new Error('not allowed'));
        written.push(text);
        return Promise.resolve();
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useClipboard', () => {
  it('has nothing to copy until something is selected', async () => {
    const { store, wrapper } = withStore(row(2));
    const { result } = renderHook(() => useClipboard(), { wrapper });
    expect(result.current.canCopy).toBe(false);
    expect(result.current.canCut).toBe(false);
    expect(await result.current.copy()).toBe(false);
    expect(written).toEqual([]);
    act(() => store.select(['n0']));
    expect(result.current.canCopy).toBe(true);
    expect(result.current.canCut).toBe(true);
  });

  it('copies the fragment a paste on the canvas reads back', async () => {
    const { store, wrapper } = withStore(row(2));
    const { result } = renderHook(() => useClipboard(), { wrapper });
    act(() => store.select(['n1']));
    expect(await result.current.copy()).toBe(true);
    expect(written).toHaveLength(1);
    const text = written[0] as string;
    expect(JSON.parse(text)).toMatchObject({
      drawsmith: 'fragment',
      nodes: [{ id: 'n1' }],
    });

    // The same text pasted into the canvas's own clipboard adds a node.
    const element = document.createElement('div');
    const detach = attachClipboard(element, store);
    const data = new DataTransfer();
    data.setData('text/plain', text);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: data });
    act(() => {
      element.dispatchEvent(paste);
    });
    detach();
    expect(store.getState().doc.nodes).toHaveLength(3);
  });

  it('cuts as one undo step, only once the clipboard has it', async () => {
    const { store, wrapper } = withStore(row(2));
    const { result } = renderHook(() => useClipboard(), { wrapper });
    act(() => store.select(['n0']));
    refuse = true;
    await act(async () => {
      expect(await result.current.cut()).toBe(false);
    });
    expect(store.getState().doc.nodes).toHaveLength(2);
    refuse = false;
    await act(async () => {
      expect(await result.current.cut()).toBe(true);
    });
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['n1']);
    act(() => {
      store.undo();
    });
    expect(store.getState().doc.nodes).toHaveLength(2);
  });

  it('cannot cut what is locked', () => {
    const { store, wrapper } = withStore(row(1));
    store.run(setLocked, { ids: ['n0'], locked: true });
    const { result } = renderHook(() => useClipboard(), { wrapper });
    act(() => store.select(['n0']));
    expect(result.current.canCopy).toBe(true);
    expect(result.current.canCut).toBe(false);
  });
});

describe('useClipboard under an onExport', () => {
  it("writes nothing and cuts nothing when the root's onExport refuses", async () => {
    const { store, wrapper } = withStore(row(2), { onExport: () => false });
    const { result } = renderHook(() => useClipboard(), { wrapper });
    act(() => store.select(['n0']));
    expect(await result.current.copy()).toBe(false);
    expect(await result.current.cut()).toBe(false);
    expect(written).toEqual([]);
    expect(store.getState().doc.nodes).toHaveLength(2);
  });
});
