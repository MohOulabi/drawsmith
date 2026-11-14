import type { KeyBinding } from '@drawsmith/react/edit';

/** The host action that fits the whole diagram in view, which the shell
 *  listens for; draw.io binds it to Ctrl+Shift+H. */
export const FIT_ACTION = 'fit';

/**
 * draw.io's chords for what both editors do, for people whose hands know
 * draw.io. Off by default: a host adds them to the defaults through the
 * shell's `bindings`, as `bindings={d => [...d, ...DRAWIO_BINDINGS]}`, and a
 * later binding wins, so where one of these takes a chord the defaults
 * use, this one is in force: Shift+Mod+G shows or hides the grid rather
 * than ungrouping (Shift+Mod+U ungroups here), and Shift+Mod+H fits the
 * view rather than hiding the selection. Lock stays Shift+Mod+L:
 * draw.io's Ctrl+L is the browser's address bar, which a page cannot keep.
 * Shift+Mod+I opens the developer tools in Chrome and Edge off Apple
 * platforms before a page sees it, so there select only nodes is the
 * palette's; and Shift+Mod+B shows the bookmarks bar in some browsers.
 */
export const DRAWIO_BINDINGS: readonly KeyBinding[] = [
  { keys: 'Shift+Mod+U', command: 'ungroup' },
  { keys: 'Shift+Mod+F', command: 'bringToFront' },
  { keys: 'Shift+Mod+B', command: 'sendToBack' },
  { keys: 'Mod+Enter', command: 'duplicate' },
  { keys: 'Shift+Mod+H', action: { type: 'host', name: FIT_ACTION } },
  { keys: 'Shift+Mod+End', action: { type: 'selectInside' } },
  { keys: 'Shift+Mod+Home', action: { type: 'selectOutside' } },
  { keys: 'Mod+Home', command: 'setCollapsed', args: { collapsed: true } },
  { keys: 'Mod+End', command: 'setCollapsed', args: { collapsed: false } },
  { keys: 'Shift+Mod+I', action: { type: 'selectNodes' } },
  { keys: 'Shift+Mod+E', action: { type: 'selectEdges' } },
  { keys: 'Alt+Shift+R', command: 'clearWaypoints' },
  { keys: 'Shift+Mod+G', command: 'toggleGrid' },
];
