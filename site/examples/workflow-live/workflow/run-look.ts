import type { DiagramDoc, Id } from '@drawsmith/core';
import { createTheme, type Marks } from '@drawsmith/core/svg';
import { RUN_MARKS } from '@drawsmith/workflow/run';
import { LINEWEIGHT_THEME } from '@/components/lineweight/lib/lineweight-theme';
import { stepTypes } from './step-types';

// [!mark marks:15]
export const WORKFLOW_THEME = createTheme(
  {
    marks: {
      waiting: { color: 'slate' }, // [!note Two states of your own beside the six a run sets.]
      skipped: { color: 'slate', dash: true },
      running: { ...RUN_MARKS.running, color: 'indigo' },
      done: { ...RUN_MARKS.done, color: 'teal' },
      held: { ...RUN_MARKS.held, color: 'amber' },
      failed: { ...RUN_MARKS.failed, color: 'rose' },
      flowing: { ...RUN_MARKS.flowing, color: 'indigo' },
      passed: { ...RUN_MARKS.passed, color: 'teal' },
    },
  },
  LINEWEIGHT_THEME
);

/** Every step waiting, for the start of a run. */
export function waitingMarks(doc: DiagramDoc): Marks {
  const marks: Record<Id, string> = {};
  for (const node of doc.nodes)
    if (stepTypes.typeOf(node) !== undefined) marks[node.id] = 'waiting';
  return marks;
}

/** Each step a finished run never started, marked skipped. */
export function skippedMarks(doc: DiagramDoc, started: Set<Id>): Marks {
  const marks: Record<Id, string> = {};
  for (const node of doc.nodes)
    if (stepTypes.typeOf(node) !== undefined && !started.has(node.id))
      marks[node.id] = 'skipped';
  return marks;
}

// [!mark words:8] [!note The words each state shows on a step's card.]
export const STATUS_WORDS: Readonly<Record<string, string>> = {
  waiting: 'Waiting',
  running: 'Running',
  held: 'Held',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
};
