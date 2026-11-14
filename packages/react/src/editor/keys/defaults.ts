// The editor's keys out of the box: the basic keys (delete, undo and
// redo, select all, Escape and the arrows), and the commands that make
// sense without a pointer with the chords Figma, FigJam and draw.io users
// know. None takes a chord browsers keep for themselves (Cmd or Ctrl with
// W, T, N, R or Q, Cmd or Ctrl with L but no Shift, Cmd with H or M on
// macOS).

import { NUDGE, NUDGE_FAR } from '../session/keymap';
import type { KeyBinding } from './keymap';

function nudges(prefix: string, step: number): KeyBinding[] {
  const arrows: [string, number, number][] = [
    ['ArrowLeft', -1, 0],
    ['ArrowRight', 1, 0],
    ['ArrowUp', 0, -1],
    ['ArrowDown', 0, 1],
  ];
  // A run of presses is one undo step, and with the grid shown each step
  // is a cell.
  return arrows.map(([key, x, y]) => ({
    keys: prefix + key,
    command: 'moveBy',
    args: { by: { x: x * step, y: y * step }, grid: true },
    repeat: true,
  }));
}

/** The editor's keys before a host changes any. */
export const DEFAULT_BINDINGS: readonly KeyBinding[] = [
  { keys: 'Mod+Z', action: { type: 'undo' } },
  { keys: 'Shift+Mod+Z', action: { type: 'redo' } },
  { keys: 'Mod+Y', action: { type: 'redo' } },
  { keys: 'Mod+A', action: { type: 'selectAll' } },
  { keys: 'Delete', command: 'deleteElements' },
  { keys: 'Backspace', command: 'deleteElements' },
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
  { keys: 'Alt+H', command: 'align', args: { edge: 'center' } },
  { keys: 'Alt+D', command: 'align', args: { edge: 'right' } },
  { keys: 'Alt+W', command: 'align', args: { edge: 'top' } },
  { keys: 'Alt+V', command: 'align', args: { edge: 'middle' } },
  { keys: 'Alt+S', command: 'align', args: { edge: 'bottom' } },
  { keys: 'Alt+Shift+H', command: 'distribute', args: { axis: 'h' } },
  { keys: 'Alt+Shift+V', command: 'distribute', args: { axis: 'v' } },

  // The basic keys read Cmd and Ctrl alike on every platform, and Delete,
  // Backspace and Escape work with Shift held too.
  { keys: 'Shift+Delete', command: 'deleteElements' },
  { keys: 'Shift+Backspace', command: 'deleteElements' },
  { keys: 'Shift+Escape', action: { type: 'escape' }, when: 'always' },
  ...(['apple', 'other'] as const).flatMap(platform => {
    const other = platform === 'apple' ? 'Ctrl' : 'Meta';
    const legacy: KeyBinding[] = [
      { keys: `${other}+Z`, action: { type: 'undo' }, platform },
      { keys: `Shift+${other}+Z`, action: { type: 'redo' }, platform },
      { keys: `${other}+Y`, action: { type: 'redo' }, platform },
      { keys: `${other}+A`, action: { type: 'selectAll' }, platform },
    ];
    return legacy;
  }),

  // A context menu without a pointer, where someone listens for one.
  { keys: 'ContextMenu', action: { type: 'contextMenu' } },
  { keys: 'Shift+F10', action: { type: 'contextMenu' } },

  // The host's own actions: the session tells whoever listens for the
  // name, and leaves the key to the browser when nobody does.
  { keys: 'Mod+K', action: { type: 'host', name: 'commandPalette' } },

  // Copying a style and pasting it onto others, as Figma has it.
  { keys: 'Alt+Mod+C', action: { type: 'copyStyle' } },
  { keys: 'Alt+Mod+V', action: { type: 'pasteStyle' } },

  // Moving the selection from element to element. Tab stays the page's,
  // so the canvas is one tab stop, and the arrows move what is selected;
  // with Alt they move the selection instead. Alt with . and , (the keys
  // printed > and <) steps through reading order, with Shift adding to the
  // selection; Alt+Enter goes into a frame and Alt+Shift+Enter out of it,
  // as Enter and Shift+Enter do in Figma (Enter alone edits the text
  // here); Alt+E follows an edge.
  { keys: 'Alt+.', action: { type: 'selectNext' }, repeat: true },
  { keys: 'Alt+,', action: { type: 'selectPrevious' }, repeat: true },
  { keys: 'Alt+Shift+.', action: { type: 'extendNext' }, repeat: true },
  { keys: 'Alt+Shift+,', action: { type: 'extendPrevious' }, repeat: true },
  { keys: 'Alt+ArrowLeft', action: { type: 'selectLeft' }, repeat: true },
  { keys: 'Alt+ArrowRight', action: { type: 'selectRight' }, repeat: true },
  { keys: 'Alt+ArrowUp', action: { type: 'selectUp' }, repeat: true },
  { keys: 'Alt+ArrowDown', action: { type: 'selectDown' }, repeat: true },
  { keys: 'Alt+Enter', action: { type: 'selectInside' } },
  { keys: 'Alt+Shift+Enter', action: { type: 'selectOutside' } },
  { keys: 'Alt+E', action: { type: 'followEdge' }, repeat: true },
];
