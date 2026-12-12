/* A run on the drawing: the marks each event sets, and how each mark looks
   with no colour of its own, for a theme's `marks`. A host adds colour and
   its own words in `createTheme({ marks })`. */

import type { Color, Id, Marks } from '@drawsmith/core';
import type { MarkStyle } from '@drawsmith/core/theme';
import type { RunEvent } from './runner';

/** The marks a run sets: a step running, held, done or failed; a line a
 *  value is passing along, and one it has passed. */
export type RunMark =
  | 'running'
  | 'held'
  | 'done'
  | 'failed'
  | 'flowing'
  | 'passed';

/** How each mark looks, in line weight and dash alone. */
export const RUN_MARKS: Readonly<Record<RunMark, MarkStyle>> = {
  running: { strokeWidth: 2.6 },
  held: { dash: true },
  done: { strokeWidth: 1.6 },
  failed: { strokeWidth: 2, dash: true },
  flowing: { strokeWidth: 2, dash: true },
  passed: { strokeWidth: 1.6 },
};

/** The run's marks in `color` (a palette key such as `indigo`, or a hex
 *  colour): `RUN_MARKS` with the colour on each, for a theme's `marks`. */
export function runMarks(color: Color): Readonly<Record<RunMark, MarkStyle>> {
  const marks = {} as Record<RunMark, MarkStyle>;
  for (const [mark, style] of Object.entries(RUN_MARKS))
    marks[mark as RunMark] = { ...style, color };
  return marks;
}

/**
 * The marks one event sets, for a mark store's `update`: a step running
 * when it starts; done, held or failed when its call ends, with the line it
 * arrived along passed; and the lines it left by flowing. An arrival and
 * the end of the run set none, so after a run that stopped the marks are a
 * picture of where it stopped.
 */
export function eventMarks(event: RunEvent): Marks {
  const marks: Record<Id, RunMark> = {};
  if (event.type === 'step-started') marks[event.step] = 'running';
  if (
    event.type === 'step-finished' ||
    event.type === 'step-held' ||
    event.type === 'step-failed'
  ) {
    if (event.edge !== undefined) marks[event.edge] = 'passed';
    marks[event.step] =
      event.type === 'step-finished'
        ? 'done'
        : event.type === 'step-held'
          ? 'held'
          : 'failed';
    if (event.type === 'step-finished')
      for (const edge of event.edges) marks[edge] = 'flowing';
  }
  return marks;
}
