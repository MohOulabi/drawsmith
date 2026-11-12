// @vitest-environment happy-dom
import {
  type Command,
  createCommandRegistry,
  registerCommand,
} from '@drawsmith/core/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { row, withStore } from './test-root';
import { commandLabel, useCommand, useCommands } from './use-command';

afterEach(cleanup);

describe('commandLabel', () => {
  it('gives a built-in its title, and makes one from any other name', () => {
    expect(commandLabel('deleteElements')).toBe('Delete');
    expect(commandLabel('group')).toBe('Group');
    expect(commandLabel('custom:deleteElements')).toBe('Delete elements');
    expect(commandLabel('custom:align-to_grid')).toBe('Align to grid');
    expect(commandLabel('custom:sendToBack2')).toBe('Send to back2');
  });
});

describe('useCommand', () => {
  it('gives a label, its shortcut, and whether it is enabled now', () => {
    const { store, wrapper } = withStore(row(3), { platform: 'other' });
    const { result } = renderHook(() => useCommand('group'), { wrapper });
    expect(result.current.name).toBe('group');
    expect(result.current.label).toBe('Group');
    expect(result.current.shortcut).toBe('Mod+G');
    expect(result.current.enabled).toBe(false);
    act(() => store.select(['n0', 'n1']));
    expect(result.current.enabled).toBe(true);
    act(() => store.select(['n0']));
    expect(result.current.enabled).toBe(false);
  });

  it('runs on the selection as one undo step', () => {
    const { store, wrapper } = withStore(row(3));
    const { result } = renderHook(() => useCommand('group'), { wrapper });
    act(() => store.select(['n0', 'n1']));
    act(() => {
      const outcome = result.current.run();
      expect(outcome.ok).toBe(true);
    });
    expect(store.getState().doc.groups).toHaveLength(1);
    expect(store.getState().canUndo).toBe(true);
    // The new group is selected, and a group of one group is allowed.
    expect(result.current.enabled).toBe(true);
  });

  it('works out enabled with its arguments, and runs with them', () => {
    const { store, wrapper } = withStore(row(2));
    const { result, rerender } = renderHook(
      ({ id }) => useCommand('relabel', { id, label: 'Node 0' }),
      { wrapper, initialProps: { id: 'n0' } }
    );
    expect(result.current.enabled).toBe(false);
    rerender({ id: 'n1' });
    expect(result.current.enabled).toBe(true);
    act(() => {
      result.current.run();
    });
    expect(store.getState().doc.nodes[1]?.label).toBe('Node 0');
    expect(result.current.enabled).toBe(false);
    act(() => {
      result.current.run({ id: 'n1', label: 'Other' });
    });
    expect(store.getState().doc.nodes[1]?.label).toBe('Other');
  });

  it('is not enabled when the command throws on its arguments', () => {
    const { wrapper } = withStore(row(2));
    const { result } = renderHook(() => useCommand('moveLayer'), { wrapper });
    expect(result.current.enabled).toBe(false);
  });

  it('finds host commands, with their titles, in the registry given', () => {
    const commands = createCommandRegistry();
    const tidy: Command<unknown> = ctx => ({
      ops: ctx.selection.length
        ? [
            {
              op: 'update',
              id: ctx.selection[0] as string,
              set: { label: 'T' },
            },
          ]
        : [],
    });
    registerCommand('custom:tidy', tidy, { title: 'Tidy up' }, commands);
    const { store, wrapper } = withStore(row(1), { commands });
    const { result } = renderHook(() => useCommand('custom:tidy'), {
      wrapper,
    });
    expect(result.current.label).toBe('Tidy up');
    expect(result.current.enabled).toBe(false);
    act(() => store.select(['n0']));
    expect(result.current.enabled).toBe(true);
    act(() => {
      result.current.run();
    });
    expect(store.getState().doc.nodes[0]?.label).toBe('T');
  });

  it('throws for a name no command has', () => {
    const { wrapper } = withStore(row(1));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      renderHook(() => useCommand('custom:missing'), { wrapper })
    ).toThrow('useCommand: no command is named custom:missing');
    quiet.mockRestore();
  });
});

describe('useCommands', () => {
  it('lists every command, built-ins first', () => {
    const commands = createCommandRegistry();
    registerCommand('custom:tidy', () => ({ ops: [] }), {}, commands);
    const { wrapper } = withStore(row(1), { commands, platform: 'apple' });
    const { result } = renderHook(() => useCommands(), { wrapper });
    const names = result.current.map(c => c.name);
    expect(names).toContain('group');
    expect(names).toContain('styleSelection');
    expect(names.at(-1)).toBe('custom:tidy');
    expect(result.current.find(c => c.name === 'bringToFront')).toEqual({
      name: 'bringToFront',
      label: 'Bring to front',
      shortcut: 'Alt+Mod+]',
      shortcutLabel: '⌥⌘]',
      ariaKeyShortcuts: 'Alt+Meta+]',
    });
    expect(result.current.find(c => c.name === 'align')?.shortcut).toBe(
      undefined
    );
    expect(result.current.at(-1)?.label).toBe('Tidy');
  });
});
