// Panning with a press: the middle button, or any button while Space is
// held. The viewport does the panning; this gesture only says which
// presses are the viewport's and shows the hand while Space is down. A
// finger is read by the session itself, which pans with one over empty
// canvas and hands two to the viewport to pinch.

import type { GestureFactory } from './types';

export const createPan: GestureFactory = ctx => {
  let space = false;
  const release = (): void => {
    if (!space) return;
    space = false;
    ctx.changed();
  };
  return {
    pans: e => e.button === 1 || space,
    key(e, down) {
      if (e.key !== ' ') return false;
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
    cursor: () => (space ? 'grab' : null),
  };
};
