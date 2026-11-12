import type { DiagramDoc } from '@drawsmith/core';
import {
  type CommandRegistry,
  createCommandRegistry,
  createDiagramStore,
  type DiagramStore,
  runCommand,
} from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import {
  createKeymap,
  DEFAULT_BINDINGS,
  type KeyEventFields,
  type KeyResult,
} from '.';

/** What the session does with a key's result, cut down to the store. */
function perform(
  store: DiagramStore,
  registry: CommandRegistry,
  result: KeyResult
): void {
  switch (result.type) {
    case 'command':
      runCommand(store, registry, result.name, result.args ?? {});
      return;
    case 'undo':
      store.undo();
      return;
    case 'redo':
      store.redo();
      return;
    case 'select-all':
      store.selectAll();
      return;
    case 'escape':
      store.clearSelection();
      return;
    case 'delete':
      runCommand(store, registry, 'deleteElements', {});
      return;
    case 'nudge':
      runCommand(store, registry, 'moveBy', {
        by: { x: result.dx, y: result.dy },
      });
      return;
  }
}

function key(key: string, mods: Partial<KeyEventFields> = {}): KeyEventFields {
  return {
    key,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
  };
}

const START = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 200, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
} as DiagramDoc;

describe('the keyboard alone', () => {
  it('selects, duplicates, nudges, groups, undoes, redoes and deletes', () => {
    const store = createDiagramStore({ doc: START });
    const registry = createCommandRegistry();
    const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'apple' });
    const type = (e: KeyEventFields) => {
      const result = keymap(e);
      expect(result, e.key).not.toBeNull();
      perform(store, registry, result as KeyResult);
      return store.getState();
    };

    let s = type(key('a', { metaKey: true }));
    expect(s.selection).toEqual(['a', 'b', 'ab']);

    s = type(key('d', { metaKey: true }));
    expect(s.doc.nodes).toHaveLength(4);
    expect(s.doc.edges).toHaveLength(2);
    const copies = s.selection;
    expect(copies).toHaveLength(2);
    const copyOf = (x: number) =>
      s.doc.nodes.find(n => copies.includes(n.id) && n.x === x);
    expect(copyOf(28)).toBeDefined();
    expect(copyOf(228)).toBeDefined();

    s = type(key('ArrowRight', { shiftKey: true }));
    expect(copyOf(38)).toBeDefined();
    expect(copyOf(238)).toBeDefined();
    expect(s.doc.nodes.find(n => n.id === 'a')?.x).toBe(0);

    // A held arrow keeps moving.
    s = type(key('ArrowDown', { repeat: true }));
    expect(copyOf(38)?.y).toBe(29);

    s = type(key('g', { metaKey: true }));
    expect(s.doc.groups).toHaveLength(1);
    const group = s.doc.groups?.[0]?.id as string;
    expect(s.selection).toEqual([group]);
    const grouped = s.doc.nodes.filter(n => n.group === group);
    expect(grouped).toHaveLength(2);

    s = type(key('z', { metaKey: true }));
    expect(s.doc.groups ?? []).toHaveLength(0);
    expect(s.doc.nodes).toHaveLength(4);

    s = type(key('Z', { metaKey: true, shiftKey: true }));
    expect(s.doc.groups).toHaveLength(1);
    store.select([group]);

    s = type(key('Backspace'));
    expect({ ...s.doc, groups: undefined }).toEqual(START);
    expect(s.doc.groups ?? []).toEqual([]);

    // Undo is not repeated by holding it down.
    expect(keymap(key('z', { metaKey: true, repeat: true }))).toBeNull();
    s = type(key('z', { metaKey: true }));
    expect(s.doc.nodes).toHaveLength(4);
  });
});
