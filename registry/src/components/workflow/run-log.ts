// A run's log as plain data: what each event of a run says, and what a run
// refused before it starts says, as keys and names a page puts in words.
// No React and no page, so a script that runs a flow prints the same lines
// the run panel shows.

import type { DiagramDoc, Id } from '@drawsmith/core';
import type { StepReport } from '@drawsmith/workflow';
import type { RunEvent } from '@drawsmith/workflow/run';

/** One line of a run's log, as keys and names; the page puts it in
 *  words. */
export interface LogLine {
  /** Milliseconds from the start of the run. */
  at: number;
  key: string;
  /** The step it is about, and its name. */
  step?: Id;
  name?: string;
  /** The outs a step took, why it failed, how the run ended, or a
   *  finding's code. */
  detail?: string;
  /** Words given with it: what a failed step said, the call limit, or a
   *  finding's sentence. */
  text?: string;
}

/** A step's id and name, for a line about it. */
function about(doc: DiagramDoc, id: Id): Pick<LogLine, 'step' | 'name'> {
  return { step: id, name: doc.nodes.find(n => n.id === id)?.label || id };
}

/**
 * The lines an event adds to the log, by event: none for a step starting
 * or a value arriving; `finished` with the outs taken, `held`, `failed`
 * with its reason and words, and `ended` with how the run ended. A host
 * gives its own `lines` for lines by type.
 */
export function eventLines(doc: DiagramDoc, event: RunEvent): LogLine[] {
  const at = event.at;
  switch (event.type) {
    case 'step-finished':
      return [
        {
          at,
          key: 'finished',
          ...about(doc, event.step),
          detail: event.outs.join(' '),
        },
      ];
    case 'step-held':
      return [{ at, key: 'held', ...about(doc, event.step) }];
    case 'step-failed':
      return [
        {
          at,
          key: 'failed',
          ...about(doc, event.step),
          detail: event.reason,
          text: event.message,
        },
      ];
    case 'ended':
      return [
        {
          at,
          key: 'ended',
          detail: event.outcome,
          ...(event.limit === undefined ? {} : { text: String(event.limit) }),
        },
      ];
    default:
      return [];
  }
}

/** The lines of a run refused before it starts: `refused`, then a
 *  `finding` for each, with its code and its sentence. */
export function refusedLines(found: readonly StepReport[]): LogLine[] {
  return [
    { at: 0, key: 'refused' },
    ...found.map(f => ({
      at: 0,
      key: 'finding',
      detail: f.code,
      text: f.message,
      ...(f.step === undefined ? {} : { step: f.step }),
    })),
  ];
}
