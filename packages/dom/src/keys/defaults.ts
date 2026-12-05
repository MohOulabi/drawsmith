// The editor's keys out of the box: the basic keys (delete, undo and
// redo, select all, Escape and the arrows), and the commands that make
// sense without a pointer with the chords Figma, FigJam and draw.io users
// know. None takes a chord browsers keep for themselves (Cmd or Ctrl with
// W, T, N, R or Q, Cmd or Ctrl with L but no Shift, Cmd with H or M on
// macOS).

import type { Kind } from '@drawsmith/core';
import { mindMap } from '@drawsmith/core/kinds';
import { NUDGE, NUDGE_FAR } from '../session/keymap';
import { type KeyBinding, kindBindings } from './keymap';

/** The host action the default keys bind to Mod+K, for a host's command
 *  palette. */
export const COMMAND_PALETTE_ACTION = 'commandPalette';

/** The host action the default keys bind to Mod+F, for a host's field
 *  that finds an element by its words. */
export const FIND_ACTION = 'find';

const ARROWS: readonly [string, number, number][] = [
  ['ArrowLeft', -1, 0],
  ['ArrowRight', 1, 0],
  ['ArrowUp', 0, -1],
  ['ArrowDown', 0, 1],
];

/** Ctrl with an arrow grows the selected nodes one way and shrinks them
 *  the other, by a unit or a grid cell, as the arrows move them: right
 *  and down grow, left and up shrink. On Apple platforms Cmd with an arrow,
 *  with or without Shift, never reaches the page and Ctrl with one is the
 *  system's, so there it is Alt+Shift with an arrow (Alt alone with one
 *  walks the selection). */
function growing(): KeyBinding[] {
  return ARROWS.flatMap(([key, x, y]) =>
    (
      [
        ['Mod', 'other'],
        ['Alt+Shift', 'apple'],
      ] as const
    ).map(([mods, platform]) => ({
      keys: `${mods}+${key}`,
      command: 'resizeBy',
      args: { by: { x, y }, grid: true },
      repeat: true,
      platform,
    }))
  );
}

/** A node added beside the one selected, connected to it, on the side
 *  the arrow points to: Alt+Shift with an arrow, draw.io's chord for it.
 *  On Apple platforms that chord resizes, Cmd with an arrow never reaches
 *  the page, Ctrl with one (with or without Shift) is the system's, and
 *  Ctrl+Alt with one is VoiceOver's, so there it is left unbound and the
 *  command palette offers it. */
function connecting(): KeyBinding[] {
  const sides: Record<string, string> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'top',
    ArrowDown: 'bottom',
  };
  return ARROWS.map(([key]) => ({
    keys: `Alt+Shift+${key}`,
    command: 'addConnectedNode',
    args: { side: sides[key] },
    platform: 'other',
  }));
}

function nudges(prefix: string, step: number): KeyBinding[] {
  // A run of presses is one undo step, and with the grid shown each step
  // is a cell.
  return ARROWS.map(([key, x, y]) => ({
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
  ...growing(),
  ...connecting(),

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
  // draw.io's key for giving a line's route back to the router.
  { keys: 'Alt+Shift+R', command: 'clearWaypoints' },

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

  // The tools by one letter, as Figma, tldraw and Excalidraw have them:
  // V selects, H is the hand that pans, T places text, L draws a line (C
  // is Figma's comment), and R, O and D arm a rectangle, an ellipse and
  // a diamond for placing. Typing into one selected node comes first: a
  // letter that would start editing its text types it (see the tool
  // action).
  { keys: 'V', action: { type: 'tool', tool: 'select' } },
  { keys: 'H', action: { type: 'tool', tool: 'pan' } },
  { keys: 'T', action: { type: 'tool', tool: 'text' } },
  { keys: 'L', action: { type: 'tool', tool: 'connect' } },
  {
    keys: 'R',
    action: { type: 'tool', tool: 'place', node: { shape: 'rect' } },
  },
  {
    keys: 'O',
    action: { type: 'tool', tool: 'place', node: { shape: 'ellipse' } },
  },
  {
    keys: 'D',
    action: { type: 'tool', tool: 'place', node: { shape: 'diamond' } },
  },

  // A context menu without a pointer, where someone listens for one.
  { keys: 'ContextMenu', action: { type: 'contextMenu' } },
  { keys: 'Shift+F10', action: { type: 'contextMenu' } },

  // The host's own actions: the session tells whoever listens for the
  // name, and leaves the key to the browser when nobody does.
  { keys: 'Mod+K', action: { type: 'host', name: COMMAND_PALETTE_ACTION } },
  // Finding an element by its words, where a host offers a find field
  // (the design system's element list does); with nobody listening, and
  // whenever the editor does not have focus, the browser finds in the
  // page.
  { keys: 'Mod+F', action: { type: 'host', name: FIND_ACTION } },

  // Zooming to the selection, as Figma has it. Shift with the key printed
  // 2 is read by its place on layouts where Shift changes it (@ on US
  // English, " on German), and is 2 itself on French AZERTY.
  { keys: 'Shift+2', action: { type: 'fitSelection' } },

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
  // From a selected thing to the handles its diagram kind shows by it,
  // going round: Enter or Space presses one, Escape goes back.
  { keys: 'Alt+K', action: { type: 'nextHandle' } },

  // A mind map's own keys, as mind-mapping tools have them, which its
  // kind brings (`mindMap.keys`); they win over the keys above there and
  // nowhere else. Tab adds a child and Enter a sibling, each with its
  // text open (F2 and a double click edit text in a mind map); Shift+Tab
  // takes a topic up a level; Alt with Up or Down moves it among its
  // siblings, as drawn; Space folds a branch; and the arrows move the
  // selection to the parent, a child or a sibling. Tab is bound only
  // here, so in every other diagram the canvas stays one tab stop; in a
  // mind map Escape then Tab leaves it.
  ...kindBindings([mindMap]),
];

/**
 * The keys an editor given `kinds` starts from: `DEFAULT_BINDINGS`, then
 * the keys the kinds bring (`kindBindings`). A kind that takes the place
 * of one of the library's own (one named `mindmap`) brings all of that
 * kind's keys, so the default keys of that name are left out first and a
 * chord it took out is bound to nothing.
 */
export function defaultBindings(
  kinds: readonly Kind[] | undefined
): readonly KeyBinding[] {
  const own = kindBindings(kinds);
  const names = new Set<string | undefined>(
    Array.isArray(kinds) ? kinds.map((k: Kind) => k?.name) : []
  );
  const kept = DEFAULT_BINDINGS.filter(
    b => b.kind === undefined || !names.has(b.kind)
  );
  if (own.length === 0 && kept.length === DEFAULT_BINDINGS.length)
    return DEFAULT_BINDINGS;
  return [...kept, ...own];
}
