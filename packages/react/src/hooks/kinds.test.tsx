// @vitest-environment happy-dom
/* A host's kinds under an `EditorRoot`: their commands by name, their
   keys in the keymap, and both in a canvas. */

import { type KeyBinding, removeBinding } from '@drawsmith/dom/edit';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { Canvas } from '../canvas';
import { keymapFor } from '../parts/root';
import { withStore } from './test-root';
import { useCommand, useCommands } from './use-command';

afterEach(cleanup);

const KINDS = [EDITED_TIMELINE];
const ADD = 'custom:timeline/addAfter';

const ENTER = {
  key: 'Enter',
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
};

describe("a kind's commands under an EditorRoot", () => {
  it('are found by name, with their label and their key', () => {
    const { store, wrapper } = withStore(timelineDoc(), {
      kinds: KINDS,
      platform: 'other',
    });
    act(() => store.setLayouts({ kinds: KINDS }));
    const { result } = renderHook(() => useCommand(ADD), { wrapper });
    expect(result.current.label).toBe('Add event after');
    expect(result.current.shortcut?.keys).toBe('Enter');
    expect(result.current.enabled).toBe(false);
    act(() => store.select(['launch']));
    expect(result.current.enabled).toBe(true);
    act(() => {
      result.current.run();
    });
    expect(store.getState().doc.nodes).toHaveLength(4);
    act(() => store.undo());
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('are listed beside the built-in ones', () => {
    const { wrapper } = withStore(timelineDoc(), { kinds: KINDS });
    const { result } = renderHook(() => useCommands(), { wrapper });
    const names = result.current.map(c => c.name);
    expect(names).toContain(ADD);
    expect(names).toContain('deleteElements');
    // A kind's own form of a built-in command has no name of its own.
    expect(names.filter(n => n.startsWith('custom:timeline/'))).toEqual([
      ADD,
      'custom:timeline/setMilestone',
      'custom:timeline/moveEvent',
      'custom:timeline/addEvent',
      'custom:timeline/shiftMilestone',
    ]);
  });

  it('are off while a switch they need is off', () => {
    const { store, wrapper } = withStore(timelineDoc(), {
      kinds: KINDS,
      abilities: { connect: false },
    });
    act(() => {
      store.setLayouts({ kinds: KINDS });
      store.select(['launch']);
    });
    const { result } = renderHook(() => useCommand(ADD), { wrapper });
    expect(result.current.enabled).toBe(false);
    act(() => {
      result.current.run();
    });
    expect(store.getState().doc).toEqual(timelineDoc());
  });
});

describe("a kind's keys under an EditorRoot", () => {
  it('come after the defaults, where a function is handed them too', () => {
    const { keys } = keymapFor(undefined, 'other', KINDS);
    expect(keys.keymap({ ...ENTER, kind: 'custom:timeline' })).toEqual({
      type: 'command',
      name: ADD,
    });
    let handed: readonly KeyBinding[] = [];
    const trimmed = keymapFor(
      defaults => {
        handed = defaults;
        return removeBinding(defaults, ADD);
      },
      'other',
      KINDS
    );
    expect(handed.filter(b => b.kind === 'custom:timeline')).toHaveLength(2);
    expect(
      trimmed.keys.keymap({ ...ENTER, kind: 'custom:timeline' })
    ).not.toMatchObject({ name: ADD });
  });

  it("come before a host's own list, which wins on the same chord", () => {
    const mine: KeyBinding[] = [{ keys: 'Enter', command: 'custom:mine' }];
    const { keys } = keymapFor(mine, 'other', KINDS);
    expect(keys.keymap({ ...ENTER, kind: 'custom:timeline' })).toEqual({
      type: 'command',
      name: 'custom:mine',
    });
    expect(
      keys.keymap({ ...ENTER, shiftKey: true, kind: 'custom:timeline' })
    ).toEqual({ type: 'command', name: ADD, args: { label: 'Milestone' } });
    // With no kinds a host's list is the list as given.
    expect(keymapFor(mine, 'other').keys.bindings).toBe(mine);
  });
});

describe('a canvas given kinds', () => {
  it('writes them to the store its commands read', () => {
    const { store, wrapper: Root } = withStore(timelineDoc(), { kinds: KINDS });
    render(
      <Root>
        <Canvas />
      </Root>
    );
    expect(store.getState().kinds).toBe(KINDS);
  });
});

describe('a canvas given shapes', () => {
  it('writes them to the store its commands read', () => {
    const shapes = [
      {
        name: 'custom:plate',
        size: { w: 100, h: 50 },
        outline: (w: number, h: number) => `M0 0H${w}V${h}H0Z`,
        flips: false,
      },
    ];
    const { store, wrapper: Root } = withStore(timelineDoc(), { shapes });
    render(
      <Root>
        <Canvas />
      </Root>
    );
    expect(store.getState().shapes).toBe(shapes);
  });
});
