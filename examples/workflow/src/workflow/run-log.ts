// A run's log: what each event says, as keys the page and the script put
// in words. The same events give the same lines wherever the run happens.

import type { DiagramDoc, Id } from '@drawsmith/core';
import { kindOf } from './kinds';
import type { RunEvent } from './run';

/** What the log says, by key; the page puts it in words. */
export type LogKey =
  | 'start'
  | 'done'
  | 'failed'
  | 'chose'
  | 'off'
  | 'waited'
  | 'ended'
  | 'nowhere'
  | 'threw'
  | 'no-output'
  | 'no-handler'
  | 'finished'
  | 'halted'
  | 'limit'
  | 'stopped'
  | 'refused'
  | 'problem';

export interface LogLine {
  /** Milliseconds from the start of the run. */
  at: number;
  key: LogKey;
  /** The step it is about, and its name. */
  step?: Id;
  name?: string;
  /** The branch a condition took, an end's outcome, what a failed step
   *  threw or named, the step limit, or a problem's code. */
  detail?: string;
  /** The branch a problem names. */
  branch?: string;
}

/** The first line of every run. */
export const START_LINE: LogLine = { at: 0, key: 'start' };

/** The lines an event adds to the log of a run of `doc`: none for a step
 *  starting, one for most, two for a step whose output leads nowhere. */
export function logLines(doc: DiagramDoc, event: RunEvent): LogLine[] {
  const at = event.at;
  if (event.type === 'started') return [];
  if (event.type === 'done') {
    if (event.end === 'refused')
      return [
        { at, key: 'refused' },
        ...(event.problems ?? []).map(p => ({
          at,
          key: 'problem' as const,
          detail: p.code,
          ...about(doc, p.step),
          ...(p.branch ? { branch: p.branch } : {}),
        })),
      ];
    if (event.end === 'limit')
      return [{ at, key: 'limit', detail: String(event.limit) }];
    return [{ at, key: event.end === 'failed' ? 'halted' : event.end }];
  }
  const step = about(doc, event.step);
  if (event.type === 'failed')
    return [{ at, key: event.reason, ...step, detail: event.detail }];
  if (event.type === 'skipped') return [{ at, key: 'off', ...step }];
  const node = doc.nodes.find(n => n.id === event.step);
  const kind = kindOf(node);
  const out = event.output;
  const line: LogLine =
    kind === 'action'
      ? { at, key: out === 'failed' ? 'failed' : 'done', ...step }
      : kind === 'condition'
        ? { at, key: 'chose', ...step, detail: out ?? '' }
        : kind === 'wait'
          ? { at, key: 'waited', ...step }
          : kind === 'end'
            ? { at, key: 'ended', ...step, detail: String(event.value ?? '') }
            : { at, key: 'done', ...step };
  if (event.lines.length || kind === 'end') return [line];
  return [line, { at, key: 'nowhere', ...step, detail: out ?? '' }];
}

/** A step's id and name, for a line about it. */
function about(doc: DiagramDoc, id: Id | undefined): Partial<LogLine> {
  if (id === undefined) return {};
  const node = doc.nodes.find(n => n.id === id);
  return { step: id, name: node?.label || id };
}
