// The editor's keys out of the box. Every key the session's own keymap
// answered keeps working; the commands that make sense without a pointer
// get the chords Figma, FigJam and draw.io users know, and none takes a
// chord browsers keep for themselves (Cmd or Ctrl with W, T, N, R or Q,
// Cmd or Ctrl with L but no Shift, Cmd with H or M on macOS).

import { NUDGE, NUDGE_FAR } from '../session/keymap';
import type { KeyBinding } from './keymap';

function nudges(prefix: string, step: number): KeyBinding[] {
  const arrows: [string, number, number][] = [
    ['ArrowLeft', -1, 0],
    ['ArrowRight', 1, 0],
    ['ArrowUp', 0, -1],
    ['ArrowDown', 0, 1],
  ];
  return arrows.map(([key, x, y]) => ({
    keys: prefix + key,
    action: { type: 'nudge', dx: x * step, dy: y * step },
    repeat: true,
  }));
}

/** The editor's keys before a host changes any. */
export const DEFAULT_BINDINGS: readonly KeyBinding[] = [
  { keys: 'Mod+Z', action: { type: 'undo' } },
  { keys: 'Shift+Mod+Z', action: { type: 'redo' } },
  { keys: 'Mod+Y', action: { type: 'redo' } },
  { keys: 'Mod+A', action: { type: 'select-all' } },
  { keys: 'Delete', action: { type: 'delete' } },
  { keys: 'Backspace', action: { type: 'delete' } },
  { keys: 'Escape', action: { type: 'escape' }, when: 'always' },
  ...nudges('', NUDGE),
  ...nudges('Shift+', NUDGE_FAR),

  { keys: 'Mod+D', command: 'duplicate' },
  { keys: 'Mod+G', command: 'group' },
  { keys: 'Shift+Mod+G', command: 'ungroup' },
  { keys: 'Alt+Mod+]', command: 'bringToFront', platform: 'apple' },
  { keys: 'Shift+Mod+]', command: 'bringToFront', platform: 'other' },
  { keys: 'Alt+Mod+[', command: 'sendToBack', platform: 'apple' },
  { keys: 'Shift+Mod+[', command: 'sendToBack', platform: 'other' },
  { keys: 'Shift+Mod+H', command: 'setHidden' },
  { keys: 'Alt+Mod+G', command: 'frameSelection' },
  { keys: 'Mod+]', command: 'bringForward' },
  { keys: 'Mod+[', command: 'sendBackward' },
  { keys: 'Shift+Mod+L', command: 'setLocked' },
  // Figma folds the layers list with Alt+L; here it folds a frame.
  { keys: 'Alt+L', command: 'setCollapsed' },
  // Drawing an edge without a pointer: select the start, then the end.
  { keys: 'Alt+C', command: 'connectSelected' },
  { keys: 'Alt+A', command: 'align', args: { edge: 'left' } },
  { keys: 'Alt+H', command: 'align', args: { edge: 'centerX' } },
  { keys: 'Alt+D', command: 'align', args: { edge: 'right' } },
  { keys: 'Alt+W', command: 'align', args: { edge: 'top' } },
  { keys: 'Alt+V', command: 'align', args: { edge: 'middleY' } },
  { keys: 'Alt+S', command: 'align', args: { edge: 'bottom' } },
  { keys: 'Alt+Shift+H', command: 'distribute', args: { axis: 'h' } },
  { keys: 'Alt+Shift+V', command: 'distribute', args: { axis: 'v' } },

  // Keys the session's own keymap also answered: it read Cmd and Ctrl
  // alike on every platform and ignored Shift on Delete, Backspace and
  // Escape. Kept so nothing anyone does today stops working.
  { keys: 'Shift+Delete', action: { type: 'delete' } },
  { keys: 'Shift+Backspace', action: { type: 'delete' } },
  { keys: 'Shift+Escape', action: { type: 'escape' }, when: 'always' },
  ...(['apple', 'other'] as const).flatMap(platform => {
    const other = platform === 'apple' ? 'Ctrl' : 'Meta';
    const legacy: KeyBinding[] = [
      { keys: `${other}+Z`, action: { type: 'undo' }, platform },
      { keys: `Shift+${other}+Z`, action: { type: 'redo' }, platform },
      { keys: `${other}+Y`, action: { type: 'redo' }, platform },
      { keys: `${other}+A`, action: { type: 'select-all' }, platform },
    ];
    return legacy;
  }),

  // A context menu without a pointer, where someone listens for one.
  { keys: 'ContextMenu', action: { type: 'context-menu' } },
  { keys: 'Shift+F10', action: { type: 'context-menu' } },

  // The host's own actions: the session tells whoever listens for the
  // name, and leaves the key to the browser when nobody does.
  { keys: 'Mod+K', action: { type: 'host', name: 'command-palette' } },

  // Copying a style and pasting it onto others, as Figma has it.
  { keys: 'Alt+Mod+C', action: { type: 'copy-style' } },
  { keys: 'Alt+Mod+V', action: { type: 'paste-style' } },

  // Moving the selection from element to element. Tab stays the page's,
  // so the canvas is one tab stop, and the arrows move what is selected;
  // with Alt they move the selection instead. Alt with . and , (the keys
  // printed > and <) steps through reading order, with Shift adding to the
  // selection; Alt+Enter goes into a frame and Alt+Shift+Enter out of it,
  // as Enter and Shift+Enter do in Figma (Enter alone edits the text
  // here); Alt+E follows an edge.
  { keys: 'Alt+.', action: { type: 'select-next' }, repeat: true },
  { keys: 'Alt+,', action: { type: 'select-previous' }, repeat: true },
  { keys: 'Alt+Shift+.', action: { type: 'extend-next' }, repeat: true },
  { keys: 'Alt+Shift+,', action: { type: 'extend-previous' }, repeat: true },
  { keys: 'Alt+ArrowLeft', action: { type: 'select-left' }, repeat: true },
  { keys: 'Alt+ArrowRight', action: { type: 'select-right' }, repeat: true },
  { keys: 'Alt+ArrowUp', action: { type: 'select-up' }, repeat: true },
  { keys: 'Alt+ArrowDown', action: { type: 'select-down' }, repeat: true },
  { keys: 'Alt+Enter', action: { type: 'select-inside' } },
  { keys: 'Alt+Shift+Enter', action: { type: 'select-outside' } },
  { keys: 'Alt+E', action: { type: 'follow-edge' }, repeat: true },
];
