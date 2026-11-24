// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import {
  type ApplyResult,
  type Command,
  type CommandEntry,
  createDiagramStore,
  type DiagramStore,
} from '@drawsmith/core/edit';
import { type EditorSession, rebind } from '@drawsmith/dom/edit';
import {
  act,
  cleanup,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from '../canvas';
import { EditorRoot } from '../parts';
import { row, withStore } from './test-root';
import {
  type CommandCall,
  type CommandValue,
  commandLabel,
  type RunCommandValue,
  useCommand,
  useCommands,
  useRunCommand,
} from './use-command';
import { useBusy, useEditorSession } from './use-editor';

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
    expect(result.current.shortcut?.keys).toBe('Mod+G');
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
    const { result } = renderHook(() => useCommand('reorderByOne'), {
      wrapper,
    });
    expect(result.current.enabled).toBe(false);
  });

  it('finds host commands, with their titles, in the list given', () => {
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
    const commands: CommandEntry[] = [
      { name: 'custom:tidy', run: tidy, label: 'Tidy up' },
    ];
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

  it('turns a host command off with a switch it needs, as a built-in is', () => {
    const rename: Command<unknown> = ctx => ({
      ops: ctx.selection.map(id => ({
        op: 'update' as const,
        id,
        set: { label: 'T' },
      })),
    });
    const commands: CommandEntry[] = [
      { name: 'custom:rename', run: rename, needs: ['editText'] },
      { name: 'custom:rename-anyway', run: rename },
    ];
    const { store, wrapper } = withStore(row(1), { commands });
    act(() => store.select(['n0']));
    const calls = [{ name: 'custom:rename' }, { name: 'custom:rename-anyway' }];
    const { result } = renderHook(() => useCommands(calls), { wrapper });
    expect(result.current.map(c => c.enabled)).toEqual([true, true]);
    act(() => store.setPolicy({ abilities: { editText: false } }));
    // The one that says what it needs turns off; the one that says
    // nothing runs as it always did.
    expect(result.current.map(c => c.enabled)).toEqual([false, true]);
    act(() => {
      result.current[0]?.run();
    });
    expect(store.getState().doc.nodes[0]?.label).not.toBe('T');
    act(() => {
      result.current[1]?.run();
    });
    expect(store.getState().doc.nodes[0]?.label).toBe('T');
    act(() => store.setPolicy({ readOnly: true }));
    expect(result.current.map(c => c.enabled)).toEqual([false, false]);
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
    const commands: CommandEntry[] = [
      { name: 'custom:tidy', run: () => ({ ops: [] }) },
    ];
    const { wrapper } = withStore(row(1), { commands, platform: 'apple' });
    const { result } = renderHook(() => useCommands(), { wrapper });
    const names = result.current.map(c => c.name);
    expect(names).toContain('group');
    expect(names).toContain('styleSelection');
    expect(names.at(-1)).toBe('custom:tidy');
    expect(result.current.find(c => c.name === 'bringToFront')).toMatchObject({
      name: 'bringToFront',
      label: 'Bring all the way to front',
      shortcut: { keys: 'Alt+Mod+]', label: '⌥⌘]', aria: 'Alt+Meta+]' },
      enabled: false,
    });
    expect(result.current.find(c => c.name === 'align')?.shortcut?.keys).toBe(
      undefined
    );
    expect(result.current.at(-1)?.label).toBe('Tidy');
  });
});

describe('useCommands with calls', () => {
  const CALLS: readonly CommandCall[] = [
    { name: 'group' },
    { name: 'align', args: { edge: 'left' } },
    { name: 'custom:nowhere' },
    { name: 'setDirection', args: { direction: 'LR' } },
  ];

  it('gives each registered command with its arguments, and re-renders only when one turns on or off', () => {
    const { store, wrapper } = withStore(row(3), { platform: 'other' });
    let renders = 0;
    const { result } = renderHook(
      () => {
        renders++;
        return useCommands(CALLS);
      },
      { wrapper }
    );
    expect(result.current.map(c => c.name)).toEqual([
      'group',
      'align',
      'setDirection',
    ]);
    expect(result.current.map(c => c.enabled)).toEqual([false, false, true]);
    expect(result.current[1]?.shortcut?.keys).toBe('Alt+A');
    const before = renders;
    act(() => store.select(['n0']));
    expect(renders).toBe(before);
    act(() => store.select(['n0', 'n1']));
    expect(result.current[0]?.enabled).toBe(true);
    act(() => {
      result.current[2]?.run();
    });
    expect(store.getState().doc.direction).toBe('LR');
    expect(result.current[2]?.enabled).toBe(false);
  });
});

describe('a command that says whether it needs arguments', () => {
  it('carries what it was given with to useCommands', () => {
    const none: Command<unknown> = () => ({ ops: [] });
    const commands: CommandEntry[] = [
      { name: 'custom:tidy', run: none, takesArgs: false },
      { name: 'custom:move', run: none, takesArgs: true },
      { name: 'custom:quiet', run: none },
    ];
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      renderHook(() => useCommands(), {
        wrapper: withStore(row(1), {
          commands: [
            {
              name: 'custom:odd',
              run: none,
              takesArgs: 'maybe' as unknown as boolean,
            },
          ],
        }).wrapper,
      })
    ).toThrow('commands[0]: takesArgs must be true or false');
    quiet.mockRestore();
    const { wrapper } = withStore(row(1), { commands });
    const { result } = renderHook(() => useCommands(), { wrapper });
    const takesArgs = (name: string) =>
      result.current.find(c => c.name === name)?.takesArgs;
    expect(takesArgs('custom:tidy')).toBe(false);
    expect(takesArgs('custom:move')).toBe(true);
    expect(takesArgs('custom:quiet')).toBeUndefined();
  });
});

describe('useRunCommand', () => {
  it('runs a command by name at the time of the event, with run options', () => {
    const { store, wrapper } = withStore(row(2));
    const { result } = renderHook(() => useRunCommand(), { wrapper });
    act(() => store.select(['n0']));
    act(() => {
      result.current.run('setHidden', { ids: ['n1'] });
    });
    expect(store.getState().doc.nodes[1]?.hidden).toBe(true);
    // Acting on the selection with no arguments.
    act(() => {
      result.current.run('setLocked');
    });
    expect(store.getState().doc.nodes[0]?.locked).toBe(true);
    const version = store.getState().version;
    act(() => {
      result.current.run(
        'setLocked',
        { ids: ['n1'] },
        { merge: true, ifVersion: version }
      );
    });
    act(() => {
      store.undo();
    });
    // The merged run was undone with the step before it.
    expect(store.getState().doc.nodes[0]?.locked).toBeUndefined();
    expect(store.getState().doc.nodes[1]?.locked).toBeUndefined();
    expect(() => result.current.run('custom:none')).toThrow();
  });

  it("gives the keys in force, which follow a host's rebinding", () => {
    const plain = withStore(row(1), { platform: 'other' });
    const { result } = renderHook(() => useRunCommand(), {
      wrapper: plain.wrapper,
    });
    expect(result.current.shortcut('setHidden')?.keys).toBe('Shift+Mod+H');
    const moved = withStore(row(1), {
      platform: 'other',
      bindings: defaults => rebind(defaults, 'setHidden', 'Shift+Alt+J'),
    });
    const other = renderHook(() => useRunCommand(), {
      wrapper: moved.wrapper,
    });
    expect(other.result.current.shortcut('setHidden')?.keys).toBe(
      'Shift+Alt+J'
    );
    expect(other.result.current.shortcut('setHidden')?.aria).toBe(
      'Alt+Shift+J'
    );
  });
});

/* A chain piled up where a person dropped it, for a tidy or an auto
   layout. */
const PILED: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 30, y: 20 },
    { id: 'c', label: 'C', x: 60, y: 40 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
  ],
};

const got: {
  editor: EditorSession | null;
  auto: CommandValue | null;
  tidy: CommandValue | null;
  values: readonly CommandValue[];
  busy: boolean;
  runner: RunCommandValue | null;
} = {
  editor: null,
  auto: null,
  tidy: null,
  values: [],
  busy: false,
  runner: null,
};

const LINE_UP: readonly CommandCall[] = [
  { name: 'align', args: { edge: 'left' } },
  { name: 'autoLayoutSelection' },
];

function Probe(): null {
  got.editor = useEditorSession();
  got.auto = useCommand('autoLayout');
  got.tidy = useCommand('tidy');
  got.values = useCommands(LINE_UP);
  got.busy = useBusy();
  got.runner = useRunCommand();
  return null;
}

function places(store: DiagramStore): string {
  return JSON.stringify(store.getState().doc.nodes.map(n => [n.x, n.y]));
}

describe('a command run from a control, with a canvas', () => {
  it('lays the diagram out through the session, busy meanwhile, as one undo step', async () => {
    const store = createDiagramStore({ doc: PILED });
    render(
      <EditorRoot store={store} platform='other'>
        <Probe />
        <Canvas />
      </EditorRoot>
    );
    await waitFor(() => expect(got.editor?.getStatus()).toBe('ok'));
    await waitFor(() => expect(got.auto?.enabled).toBe(true));
    const before = places(store);
    let outcome: ApplyResult | undefined;
    act(() => {
      outcome = got.auto?.run();
    });
    // Laid out in the background: nothing has changed yet.
    expect(outcome).toMatchObject({ ok: true, changed: false });
    expect(got.busy).toBe(true);
    expect(got.auto?.enabled).toBe(false);
    await waitFor(() => expect(got.busy).toBe(false));
    expect(places(store)).not.toBe(before);
    expect(got.auto?.enabled).toBe(true);
    act(() => {
      store.undo();
    });
    expect(places(store)).toBe(before);
  });

  it('tidies the diagram up through the session at once, as one undo step', async () => {
    const store = createDiagramStore({ doc: PILED });
    render(
      <EditorRoot store={store} platform='other'>
        <Probe />
        <Canvas />
      </EditorRoot>
    );
    await waitFor(() => expect(got.editor?.getStatus()).toBe('ok'));
    await waitFor(() => expect(got.tidy?.enabled).toBe(true));
    const before = places(store);
    let outcome: ApplyResult | undefined;
    act(() => {
      outcome = got.tidy?.run();
    });
    expect(outcome).toMatchObject({ ok: true, changed: true });
    expect(got.busy).toBe(false);
    expect(places(store)).not.toBe(before);
    act(() => {
      store.undo();
    });
    expect(places(store)).toBe(before);
  });

  it('gives align the boxes the canvas draws, and lays a selection out by name', async () => {
    // No sizes in the document: only the drawn boxes say where edges are.
    const store = createDiagramStore({ doc: PILED });
    render(
      <EditorRoot store={store} platform='other'>
        <Probe />
        <Canvas />
      </EditorRoot>
    );
    await waitFor(() => expect(got.editor?.getStatus()).toBe('ok'));
    const [align, autoSel] = got.values;
    expect(align?.enabled).toBe(false);
    act(() => store.select(['a', 'b']));
    await waitFor(() => expect(got.values[0]?.enabled).toBe(true));
    act(() => {
      got.values[0]?.run();
    });
    const nodes = store.getState().doc.nodes;
    expect(nodes[0]?.x).toBe(nodes[1]?.x);
    expect(autoSel?.name).toBe('autoLayoutSelection');
    expect(got.values[1]?.enabled).toBe(true);
    const version = store.getState().version;
    act(() => {
      got.runner?.run('autoLayoutSelection');
    });
    expect(got.busy).toBe(true);
    await waitFor(() => expect(got.busy).toBe(false));
    expect(store.getState().version).toBeGreaterThan(version);
  });

  it('falls back to the store with no canvas, where an auto layout has nothing to do', () => {
    const { store, wrapper } = withStore(PILED);
    const tidy = renderHook(() => useCommand('autoLayout'), { wrapper });
    const busy = renderHook(() => useBusy(), { wrapper });
    expect(tidy.result.current.enabled).toBe(false);
    expect(busy.result.current).toBe(false);
    const version = store.getState().version;
    act(() => {
      expect(tidy.result.current.run()).toMatchObject({
        ok: true,
        changed: false,
      });
    });
    expect(store.getState().version).toBe(version);
    // Any other command still runs on the store.
    const lock = renderHook(() => useCommand('setLocked', { ids: ['a'] }), {
      wrapper,
    });
    act(() => {
      lock.result.current.run();
    });
    expect(store.getState().doc.nodes[0]?.locked).toBe(true);
  });
});
