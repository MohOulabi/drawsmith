// Panning with a press: the middle button, any button while Space is
// held, or any press with the pan tool. The viewport does the panning;
// this gesture only says which presses are the viewport's and shows the
// hand while Space is down or the tool is armed. A finger is read by the
// session itself, which pans with one over empty canvas (over anything
// with the pan tool) and hands two to the viewport to pinch.

import type { GestureFactory } from './types';

/** The tool with which every press pans the view and selects nothing. */
export const PAN_TOOL = 'pan';

export const createPan: GestureFactory = ctx => {
  let space = false;
  const release = (): void => {
    if (!space) return;
    space = false;
    ctx.changed();
  };
  return {
    pans: e => e.button === 1 || space || ctx.tool() === PAN_TOOL,
    key(e, down) {
      if (e.key === 'Escape' && down && ctx.tool() === PAN_TOOL) {
        // Escape gives the pointer back to select, as it does for the
        // other tools.
        e.preventDefault();
        ctx.setTool('select');
        return true;
      }
      if (e.key !== ' ') return false;
      // Where Space is bound (it folds a branch in a mind map) and there
      // is a selection for it to act on, the key is the keymap's.
      if (
        down &&
        !space &&
        ctx.store.getState().selection.length > 0 &&
        ctx.bound(e)
      )
        return false;
      if (!down) {
        release();
        return true;
      }
      // Space held turns a drag into a pan, and must not scroll the page.
      e.preventDefault();
      if (!space) {
        space = true;
        ctx.changed();
      }
      return true;
    },
    blur: release,
    cursor: () =>
      space || ctx.tool() === PAN_TOOL ? ctx.feel().cursors.grab : null,
  };
};
