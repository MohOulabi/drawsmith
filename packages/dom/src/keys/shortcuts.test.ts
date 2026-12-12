import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, type StoreState } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { DEFAULT_LABELS, withKinds } from '../labels';
import { keyCaps } from './chord';
import { DEFAULT_BINDINGS, defaultBindings } from './defaults';
import { addBinding, createKeymap, type KeyBinding } from './keymap';
import {
  type KeyShortcut,
  listShortcuts,
  SHORTCUT_GROUPS,
  shortcutPlace,
} from './shortcuts';

// The keys in force as a list a host draws: named, written for the
// platform, grouped from the bindings, and marked by whether they do
// anything where the selection is.

const FLOW: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 80, h: 40 },
    { id: 'b', label: 'B', x: 200, y: 0, w: 80, h: 40 },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
};

const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'root', label: 'Plan' },
    { id: 'one', label: 'One' },
  ],
  edges: [{ id: 'l', from: 'root', to: 'one' }],
};

function stateOf(doc: DiagramDoc, more: Partial<StoreState> = {}) {
  const store = createDiagramStore({ doc });
  return { ...store.getState(), ...more };
}

const byLabel = (list: readonly KeyShortcut[], label: string) =>
  list.find(s => s.label === label);

describe('listShortcuts', () => {
  const apple = createKeymap(DEFAULT_BINDINGS, { platform: 'apple' });

  it('names each thing the keys do once, with every chord that does it', () => {
    const list = listShortcuts(apple, { place: shortcutPlace(stateOf(FLOW)) });
    const undo = byLabel(list, 'Undo');
    expect(undo?.group).toBe('general');
    expect(undo?.chords.map(c => c.label)).toEqual(['⌘Z', '⌃Z']);
    expect(undo?.applies).toBe(true);
    const del = byLabel(list, 'Delete');
    expect(del?.group).toBe('edit');
    expect(del?.chords.map(c => c.label)).toEqual(['⌦', '⌫', '⇧⌦', '⇧⌫']);
    expect(del?.name).toBe('deleteElements');
    // Ids are unique, and the groups come in their order.
    expect(new Set(list.map(s => s.id)).size).toBe(list.length);
    const order = list.map(s => SHORTCUT_GROUPS.indexOf(s.group));
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  it('reads each group from what the binding is', () => {
    const list = listShortcuts(apple, { place: shortcutPlace(stateOf(FLOW)) });
    const group = (label: string) => byLabel(list, label)?.group;
    expect(group('Move')).toBe('arrange');
    expect(group('Grow or shrink')).toBe('arrange');
    expect(group('Connect selected')).toBe('lines');
    expect(group('Duplicate')).toBe('edit');
    expect(group('Select next')).toBe('select');
    expect(group('Clear selection')).toBe('select');
    expect(group('Copy style')).toBe('edit');
    expect(group('Zoom to selection')).toBe('view');
    expect(group('Select')).toBe('tools');
    expect(group('Rectangle')).toBe('tools');
    expect(group('Command palette')).toBe('general');
  });

  it('lists a kind’s own keys only while the document holds that kind', () => {
    const flow = listShortcuts(apple, { place: shortcutPlace(stateOf(FLOW)) });
    expect(flow.some(s => s.group === 'kind')).toBe(false);
    const map = listShortcuts(apple, { place: shortcutPlace(stateOf(MAP)) });
    const child = byLabel(map, 'Add child');
    expect(child).toMatchObject({
      group: 'kind',
      kind: 'mindmap',
      kindLabel: 'Mind map',
      applies: true,
    });
    expect(child?.chords.map(c => c.keys)).toEqual(['Tab']);
    // Where the mind map takes Alt+Up over, the walk it stands for does
    // nothing.
    expect(byLabel(map, 'Select above')?.applies).toBe(false);
    expect(byLabel(flow, 'Select above')?.applies).toBe(true);
  });

  it('says a row’s keys apply only while a row is selected', () => {
    const none = listShortcuts(apple, { place: shortcutPlace(stateOf(FLOW)) });
    const rows = none.filter(s => s.group === 'rows');
    expect(rows.map(s => s.label)).toContain('Add row');
    expect(rows.every(s => !s.applies)).toBe(true);
    const row = shortcutPlace(
      stateOf(FLOW, {
        selection: ['a'],
        row: { id: 'a', compartment: 0, row: 0 },
      })
    );
    const some = listShortcuts(apple, { place: row });
    expect(some.filter(s => s.group === 'rows').every(s => s.applies)).toBe(
      true
    );
    // A row's Up goes to the row above, so the nudge no longer moves on
    // Up alone; it still moves on the other arrows.
    expect(byLabel(some, 'Move')?.applies).toBe(true);
  });

  it('names a host kind’s keys in its words, under its name', () => {
    const kinds = [EDITED_TIMELINE];
    const keymap = createKeymap(defaultBindings(kinds), { platform: 'other' });
    const store = createDiagramStore({ doc: timelineDoc(), kinds });
    const labels = withKinds(DEFAULT_LABELS, kinds);
    const list = listShortcuts(keymap, {
      labels,
      place: shortcutPlace(store.getState()),
    });
    const own = list.filter(s => s.kind === 'custom:timeline');
    expect(own.length).toBeGreaterThan(0);
    expect(own.every(s => s.group === 'kind' && s.applies)).toBe(true);
    expect(own[0]?.kindLabel).toBe(labels.kinds['custom:timeline']?.label);
    expect(own.flatMap(s => s.chords.map(c => c.keys))).toContain('Enter');
  });

  it('leaves out a binding another takes over everywhere', () => {
    const bindings: KeyBinding[] = addBinding(DEFAULT_BINDINGS, {
      keys: 'Mod+D',
      command: 'group',
    });
    const list = listShortcuts(createKeymap(bindings, { platform: 'other' }));
    expect(byLabel(list, 'Duplicate')).toBeUndefined();
    expect(byLabel(list, 'Group')?.chords.map(c => c.label)).toEqual([
      'Ctrl+G',
      'Ctrl+D',
    ]);
    // Only the platform's own bindings are listed.
    expect(byLabel(list, 'Undo')?.chords.map(c => c.label)).toEqual([
      'Ctrl+Z',
      'Meta+Z',
    ]);
  });

  it('takes a host’s word for a binding first', () => {
    const list = listShortcuts(apple, {
      label: b =>
        'command' in b && b.command === 'align'
          ? `Align ${(b.args as { edge: string }).edge}`
          : undefined,
    });
    expect(byLabel(list, 'Align left')?.chords.map(c => c.keys)).toEqual([
      'Alt+A',
    ]);
    expect(byLabel(list, 'Align')).toBeUndefined();
  });
});

describe('keyCaps', () => {
  it('gives each key of a chord, named for a screen reader', () => {
    expect(keyCaps('Shift+Mod+Z', { platform: 'apple' })).toEqual([
      { label: '⇧', key: 'Shift' },
      { label: '⌘', key: 'Command' },
      { label: 'Z', key: 'Z' },
    ]);
    expect(keyCaps('Alt+ArrowLeft', { platform: 'other' })).toEqual([
      { label: 'Alt', key: 'Alt' },
      { label: '←', key: 'ArrowLeft' },
    ]);
    expect(keyCaps('Alt+Space', { platform: 'apple' })).toEqual([
      { label: '⌥', key: 'Option' },
      { label: 'Space', key: 'Space' },
    ]);
  });
});
