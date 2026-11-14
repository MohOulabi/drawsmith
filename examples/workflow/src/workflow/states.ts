// How a run looks: each state a mark can be, styled in the theme the
// editor draws with, so the canvas and every picture exported during a
// run show the same thing (see `Theme.marks`). Only motion is left to the
// page's stylesheet. The hand colour is kept for what a person does, so a
// run is drawn in Iron gall, the palette's ink: a step running in a
// heavier line, one done in a lighter one, one that failed dashed, one
// skipped dashed in its own graphite; a line data is passing along dashed
// and heavier, and one it has passed in ink. The card's chip says each
// step's state again in an icon and a word. The page gives these to the
// editor as Lineweight's theme with `marks`.

import type { MarkStyle } from '@drawsmith/core/svg';

/** The run's states, by the mark a runner sets. */
export const RUN_MARKS: Readonly<Record<string, MarkStyle>> = {
  waiting: {},
  running: { color: 'indigo', strokeWidth: 2.6 },
  done: { color: 'indigo', strokeWidth: 1.6 },
  failed: { color: 'indigo', strokeWidth: 2, dash: true },
  skipped: { dash: true },
  flowing: { color: 'indigo', strokeWidth: 2, dash: true },
  passed: { color: 'indigo' },
};
