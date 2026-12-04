import { addBinding, type KeyBinding, rebind } from '@drawsmith/react/edit';

// [!mark keys:12] [!note A function of the defaults, kept outside any component, so the keys are built once.]
export function bindings(defaults: readonly KeyBinding[]): KeyBinding[] {
  // [!note Duplicate moves from Mod+D, which many browsers keep for bookmarks.]
  let keys = rebind(defaults, 'duplicate', 'Mod+Shift+D');
  // [!note Mod+S becomes an action of your own, answered by useKeyAction.]
  keys = addBinding(keys, {
    keys: 'Mod+S',
    action: { type: 'host', name: 'save-now' },
  });
  // [!note A command with its arguments: line the selection up on one level.]
  return addBinding(keys, {
    keys: 'Mod+E',
    command: 'align',
    args: { edge: 'middle' },
  });
}
