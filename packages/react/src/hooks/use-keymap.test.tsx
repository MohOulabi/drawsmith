// @vitest-environment happy-dom

import {
  addBinding,
  DEFAULT_BINDINGS,
  type KeyBinding,
  rebind,
} from '@drawsmith/dom/edit';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorRoot, type EditorRootProps } from '../parts/root';
import { row, withStore } from './test-root';
import { useCommand, useKeymap } from './use-command';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('a command shortcut', () => {
  it('gives the keys, their text and the aria value on Apple platforms', () => {
    const { wrapper } = withStore(row(2), { platform: 'apple' });
    const { result } = renderHook(() => useCommand('duplicate'), { wrapper });
    expect(result.current.shortcut?.keys).toBe('Mod+D');
    expect(result.current.shortcut?.label).toBe('⌘D');
    expect(result.current.shortcut?.aria).toBe('Meta+D');
  });

  it('gives them elsewhere', () => {
    const { wrapper } = withStore(row(2), { platform: 'other' });
    const { result } = renderHook(() => useCommand('ungroup'), { wrapper });
    expect(result.current.shortcut?.keys).toBe('Shift+Mod+G');
    expect(result.current.shortcut?.label).toBe('Ctrl+Shift+G');
    expect(result.current.shortcut?.aria).toBe('Control+Shift+G');
  });

  it('is found by the arguments the hook was given', () => {
    const { wrapper } = withStore(row(2), { platform: 'other' });
    const { result } = renderHook(
      () => ({
        left: useCommand('align', { edge: 'left' }),
        bottom: useCommand('align', { edge: 'bottom' }),
        bare: useCommand('align'),
      }),
      { wrapper }
    );
    expect(result.current.left.shortcut?.label).toBe('Alt+A');
    expect(result.current.bottom.shortcut?.label).toBe('Alt+S');
    expect(result.current.bare.shortcut?.keys).toBeUndefined();
  });

  it('follows the host keymap', () => {
    const list: readonly KeyBinding[] = [
      { keys: 'Shift+D', command: 'duplicate' },
    ];
    const { wrapper } = withStore(row(2), {
      platform: 'other',
      bindings: list,
    });
    const { result } = renderHook(
      () => ({ dup: useCommand('duplicate'), group: useCommand('group') }),
      { wrapper }
    );
    expect(result.current.dup.shortcut?.label).toBe('Shift+D');
    expect(result.current.group.shortcut?.keys).toBeUndefined();
  });

  it('changes when the host keymap changes', () => {
    const { store } = withStore(row(2));
    const { container, rerender } = render(
      <EditorRoot store={store} platform='apple'>
        <Shown />
      </EditorRoot>
    );
    expect(container.textContent).toBe('⌘D');
    rerender(
      <EditorRoot
        store={store}
        platform='apple'
        bindings={d => rebind(d, 'duplicate', 'Alt+Mod+D')}
      >
        <Shown />
      </EditorRoot>
    );
    expect(container.textContent).toBe('⌥⌘D');
  });
});

function Shown() {
  return <p>{useCommand('duplicate').shortcut?.label}</p>;
}

describe('useKeymap', () => {
  it('gives the bindings in force and the function for the session', () => {
    const extra: KeyBinding = { keys: 'Mod+K', command: 'custom:palette' };
    const bindings = (d: readonly KeyBinding[]) => addBinding(d, extra);
    const { wrapper } = withStore(row(1), { platform: 'other', bindings });
    const { result } = renderHook(() => useKeymap(), { wrapper });
    expect(result.current.platform).toBe('other');
    expect(result.current.bindings).toEqual([...DEFAULT_BINDINGS, extra]);
    const k = result.current.keymap;
    expect(
      k({
        key: 'k',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      })
    ).toEqual({ type: 'command', name: 'custom:palette' });
    expect(k.platform).toBe('other');
  });

  it('keeps its value across renders', () => {
    const { wrapper } = withStore(row(1), { platform: 'other' });
    const { result, rerender } = renderHook(() => useKeymap(), { wrapper });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it('reads the platform from the browser when not given', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' });
    const { wrapper } = withStore(row(1));
    const { result } = renderHook(() => useKeymap(), { wrapper });
    expect(result.current.platform).toBe('apple');
  });
});

function Label() {
  const dup = useCommand('duplicate');
  return (
    <button type='button' aria-keyshortcuts={dup.shortcut?.aria}>
      {`${dup.label} ${dup.shortcut?.label}`}
    </button>
  );
}

async function hydrate(props: Omit<EditorRootProps, 'children'>) {
  const html = renderToString(
    <EditorRoot {...props}>
      <Label />
    </EditorRoot>
  );
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.append(container);
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  await act(async () => {
    hydrateRoot(
      container,
      <EditorRoot {...props}>
        <Label />
      </EditorRoot>,
      { onRecoverableError: e => console.error(e) }
    );
  });
  const calls = errors.mock.calls.length;
  errors.mockRestore();
  return { html, calls, after: container.innerHTML };
}

describe('server render and hydration', () => {
  it('agree when the platform is given', async () => {
    vi.stubGlobal('navigator', { platform: 'Win32' });
    const { html, calls, after } = await hydrate({
      defaultDoc: row(1),
      platform: 'apple',
    });
    expect(html).toBe(
      '<button type="button" aria-keyshortcuts="Meta+D">Duplicate ⌘D</button>'
    );
    expect(calls).toBe(0);
    expect(after).toBe(html);
  });

  it('agree when it is detected, and the browser then shows its own', async () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' });
    const { html, calls, after } = await hydrate({ defaultDoc: row(1) });
    // A server cannot know: it writes the keys for other platforms.
    expect(html).toContain('Duplicate Ctrl+D');
    expect(calls).toBe(0);
    expect(after).toBe(
      '<button type="button" aria-keyshortcuts="Meta+D">Duplicate ⌘D</button>'
    );
  });
});
