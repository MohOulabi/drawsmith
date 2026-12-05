// A run's log: what each event says, as keys the page and the script put
// in words. The lines are the run panel's (`eventLines`), with a step that
// left said by its type. The same events give the same lines wherever the
// run happens.

import type { DiagramDoc } from '@drawsmith/core';
import type { RunEvent } from '@drawsmith/workflow/run';
import { eventLines, type LogLine } from '@/components/workflow/run-log';
import { isOff, type OrderStepTypes } from './step-types';

/** The first line of every run. */
export const START_LINE: LogLine = { at: 0, key: 'start' };

/**
 * The lines an event of a run of `doc` adds: the run panel's for every
 * event but a step that left, which is said by its type (an action done or
 * failed, a condition's answer, a wait over, an end's outcome, a step
 * passed over because it is off), with a second line when the out it took
 * leads nowhere.
 */
export function orderLines(
  stepTypes: OrderStepTypes,
  doc: DiagramDoc,
  event: RunEvent
): LogLine[] {
  if (event.type !== 'step-finished') return eventLines(doc, event);
  const [said] = eventLines(doc, event);
  const at = event.at;
  const step = { step: event.step, ...(said?.name ? { name: said.name } : {}) };
  const node = doc.nodes.find(n => n.id === event.step);
  const stepType = stepTypes.typeOf(node);
  const out = event.outs[0] ?? '';
  const line: LogLine =
    node && isOff(node)
      ? { at, key: 'off', ...step }
      : stepType === 'action'
        ? { at, key: out === 'failed' ? 'action-failed' : 'done', ...step }
        : stepType === 'condition'
          ? { at, key: 'chose', ...step, detail: out }
          : stepType === 'wait'
            ? { at, key: 'waited', ...step }
            : stepType === 'end' && node
              ? {
                  at,
                  key: 'outcome',
                  ...step,
                  detail: String(stepTypes.settingsOf(node).outcome ?? ''),
                }
              : { at, key: 'done', ...step };
  if (event.edges.length || event.outs.length === 0) return [line];
  return [line, { at, key: 'nowhere', ...step, detail: out }];
}
