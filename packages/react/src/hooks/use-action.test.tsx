// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from '../canvas';
import { addBinding, DEFAULT_BINDINGS } from '../editor/keys';
import type { EditorSession } from '../editor/session';
import { EditorRoot } from '../parts';
import { withStore } from './test-root';
import { type ActionValue, useAction, useKeyAction } from './use-action';
import { useCommand } from './use-command';
import { useEditorSession } from './use-editor';

afterEach(cleanup);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [],
};

describe('useAction', () => {
  it('gives undo and redo with their labels, keys and state', () => {
    const { store, wrapper } = withStore(DOC, { platform: 'apple' });
    const undo = renderHook(() => useAction('undo'), { wrapper });
    const redo = renderHook(() => useAction('redo'), { wrapper });
    expect(undo.result.current).toMatchObject({
      name: 'undo',
      label: 'Undo',
      shortcut: { keys: 'Mod+Z', label: '⌘Z', aria: 'Meta+Z' },
      enabled: false,
    });
    expect(redo.result.current.shortcut?.keys).toBe('Shift+Mod+Z');
    act(() => {
      store.apply([{ op: 'update', id: 'a', set: { label: 'Go' } }]);
    });
    expect(undo.result.current.enabled).toBe(true);
    act(() => {
      expect(undo.result.current.run()).toBe(true);
    });
    expect(store.getState().doc.nodes[0]?.label).toBe('Start');
    expect(redo.result.current.enabled).toBe(true);
    act(() => {
      redo.result.current.run();
    });
    expect(store.getState().doc.nodes[0]?.label).toBe('Go');
  });

  it('deletes the selection as a command, and is off with nothing selected', () => {
    const { store, wrapper } = withStore(DOC, { platform: 'other' });
    const del = renderHook(() => useCommand('deleteElements'), { wrapper });
    expect(del.result.current.enabled).toBe(false);
    expect(del.result.current.label).toBe('Delete');
    expect(del.result.current.shortcut?.label).toBe('Del');
    act(() => store.select(['a']));
    expect(del.result.current.enabled).toBe(true);
    act(() => {
      del.result.current.run();
    });
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['b']);
  });

  it('selects all, and clears the selection with escape', () => {
    const { store, wrapper } = withStore(DOC, { platform: 'other' });
    const all = renderHook(() => useAction('selectAll'), { wrapper });
    const esc = renderHook(() => useAction('escape'), { wrapper });
    expect(all.result.current).toMatchObject({
      label: 'Select all',
      shortcut: { keys: 'Mod+A', label: 'Ctrl+A', aria: 'Control+A' },
      enabled: true,
    });
    expect(esc.result.current).toMatchObject({
      label: 'Clear selection',
      shortcut: { keys: 'Escape', label: 'Esc', aria: 'Escape' },
      enabled: false,
    });
    act(() => {
      all.result.current.run();
    });
    expect([...store.getState().selection].sort()).toEqual(['a', 'b']);
    expect(esc.result.current.enabled).toBe(true);
    act(() => {
      esc.result.current.run();
    });
    expect(store.getState().selection).toEqual([]);
  });

  it('takes its words from the editor’s labels and keys from the keymap', () => {
    const { wrapper } = withStore(DOC, {
      platform: 'other',
      labels: { actions: { selectAll: 'Alles' } },
      bindings: d => [...d, { keys: 'Alt+A', action: { type: 'selectAll' } }],
    });
    const all = renderHook(() => useAction('selectAll'), { wrapper });
    expect(all.result.current.label).toBe('Alles');
    // The first binding in force is the one shown.
    expect(all.result.current.shortcut?.keys).toBe('Mod+A');
  });

  it('is off when the store has nothing to select', () => {
    const { wrapper } = withStore({ version: 1, nodes: [], edges: [] });
    const all = renderHook(() => useAction('selectAll'), { wrapper });
    const value: ActionValue = all.result.current;
    expect(value.enabled).toBe(false);
  });
});

/** The session the hooks see, for the test to read. */
const seen: { editor: EditorSession | null } = { editor: null };

function Probe() {
  seen.editor = useEditorSession();
  return null;
}

/** A canvas under an `EditorRoot`. */
function setup(
  store: DiagramStore,
  children?: React.ReactNode,
  bindings?: Parameters<typeof EditorRoot>[0]['bindings']
) {
  const out = render(
    <EditorRoot
      store={store}
      platform='other'
      {...(bindings ? { bindings } : {})}
    >
      <Probe />
      {children}
      <Canvas />
    </EditorRoot>
  );
  const svg = out.container.querySelector(
    'svg.drawsmith-diagram'
  ) as SVGSVGElement;
  return { ...out, seen, svg };
}

function Listener(props: { name: string; handler: () => unknown }) {
  useKeyAction(props.name, props.handler);
  return null;
}

describe('useKeyAction', () => {
  it('hears a key bound to the host’s own action, and keeps it', async () => {
    const store = createDiagramStore({ doc: DOC });
    const handler = vi.fn();
    const { seen, svg } = setup(
      store,
      <Listener name='commandPalette' handler={handler} />
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    const press = () =>
      fireEvent.keyDown(svg, { key: 'k', code: 'KeyK', ctrlKey: true });
    expect(press()).toBe(false);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('leaves the key to the browser when nobody listens', async () => {
    const store = createDiagramStore({ doc: DOC });
    const handler = vi.fn();
    const { seen, svg } = setup(
      store,
      <Listener name='something-else' handler={handler} />
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    expect(
      fireEvent.keyDown(svg, { key: 'k', code: 'KeyK', ctrlKey: true })
    ).toBe(true);
    expect(handler).not.toHaveBeenCalled();
  });

  it('leaves the key alone when the handler says it did nothing', async () => {
    const store = createDiagramStore({ doc: DOC });
    const { seen, svg } = setup(
      store,
      <Listener name='commandPalette' handler={() => false} />
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    expect(
      fireEvent.keyDown(svg, { key: 'k', code: 'KeyK', ctrlKey: true })
    ).toBe(true);
  });

  it('follows a binding the host adds, and not in a text field', async () => {
    const store = createDiagramStore({ doc: DOC });
    const handler = vi.fn();
    const bindings = addBinding(DEFAULT_BINDINGS, {
      keys: 'Mod+F',
      action: { type: 'host', name: 'search' },
    });
    const { seen, svg } = setup(
      store,
      <Listener name='search' handler={handler} />,
      bindings
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    fireEvent.keyDown(svg, { key: 'f', code: 'KeyF', ctrlKey: true });
    expect(handler).toHaveBeenCalledTimes(1);
    // Keys typed into a text field are never the host's.
    const field = document.createElement('textarea');
    svg.appendChild(field);
    fireEvent.keyDown(field, { key: 'f', code: 'KeyF', ctrlKey: true });
    expect(handler).toHaveBeenCalledTimes(1);
    field.remove();
  });
});

describe('EditorSession.focus', () => {
  it('gives the canvas focus', async () => {
    const store = createDiagramStore({ doc: DOC });
    const { seen, svg } = setup(store);
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    expect(document.activeElement).not.toBe(svg);
    act(() => seen.editor?.focus());
    expect(document.activeElement).toBe(svg);
  });
});

/* a → b, with c on its own and a filled. */
const JOINED: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0, style: { fill: 'teal' } },
    { id: 'b', label: 'End', x: 240, y: 0 },
    { id: 'c', label: 'Aside', x: 0, y: 200 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const acts: Record<string, ActionValue> = {};

function Actions(): null {
  acts.connected = useAction('selectConnected');
  acts.reachable = useAction('selectReachable');
  acts.copy = useAction('copyStyle');
  acts.paste = useAction('pasteStyle');
  return null;
}

describe('useAction on the session’s key actions', () => {
  it('grows the selection along edges only when there is more to reach', async () => {
    const store = createDiagramStore({ doc: JOINED });
    const { seen } = setup(store, <Actions />);
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    expect(acts.connected?.label).toBe('Select connected');
    expect(acts.connected?.enabled).toBe(false);
    act(() => store.select(['c']));
    // Nothing is connected to c.
    expect(acts.connected?.enabled).toBe(false);
    act(() => store.select(['a']));
    expect(acts.connected?.enabled).toBe(true);
    expect(acts.reachable?.enabled).toBe(true);
    act(() => {
      acts.reachable?.run();
    });
    expect([...store.getState().selection].sort()).toEqual(['a', 'ab', 'b']);
    expect(acts.reachable?.enabled).toBe(false);
  });

  it('copies the style of one element and pastes it on the selection', async () => {
    const store = createDiagramStore({ doc: JOINED });
    const { seen } = setup(store, <Actions />);
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    expect(acts.copy?.enabled).toBe(false);
    expect(acts.paste?.enabled).toBe(false);
    act(() => store.select(['a', 'b']));
    expect(acts.copy?.enabled).toBe(false);
    act(() => store.select(['a']));
    expect(acts.copy?.enabled).toBe(true);
    // Nothing copied yet.
    expect(acts.paste?.enabled).toBe(false);
    act(() => {
      expect(acts.copy?.run()).toBe(true);
    });
    expect(acts.paste?.enabled).toBe(true);
    act(() => store.clearSelection());
    expect(acts.paste?.enabled).toBe(false);
    act(() => store.select(['b']));
    act(() => {
      expect(acts.paste?.run()).toBe(true);
    });
    expect(store.getState().doc.nodes[1]?.style?.fill).toBe('teal');
  });

  it('selects along edges without a canvas, and leaves styles alone', () => {
    const { store, wrapper } = withStore(JOINED);
    const connected = renderHook(() => useAction('selectConnected'), {
      wrapper,
    });
    const copy = renderHook(() => useAction('copyStyle'), { wrapper });
    act(() => store.select(['b']));
    expect(copy.result.current.enabled).toBe(false);
    expect(copy.result.current.run()).toBe(false);
    act(() => {
      expect(connected.result.current.run()).toBe(true);
    });
    expect([...store.getState().selection].sort()).toEqual(['a', 'ab', 'b']);
  });
});
