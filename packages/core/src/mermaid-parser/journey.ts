/**
 * The user journey parser (`journey`).
 *
 * Every body line is one of `title <text>`, `section <text>` or a task:
 * `Task name: 5: Me, Cat`. A task line is cut at its first two colons into
 * a name, a score and the actors; the score and the actors may be missing,
 * and what the score says is the adapter's business. Each line is looked at
 * once, so the parser is linear.
 */

import type { SectionStatement, TitleStatement } from './headings';
import { heading, labelIn } from './headings';
import { base, common, eachLine, headerRest, invalid } from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import { span } from './source';
import type {
  DiagramBase,
  FlowAccessibility,
  FlowComment,
  Label,
  Span,
} from './types';

/** `title My working day`: the diagram's title. */
export type JourneyTitle = TitleStatement;

/** `section Go to work`: a group of the tasks after it, up to the next
 *  section. */
export type JourneySection = SectionStatement;

/** `Make tea: 5: Me, Cat`: a task, its score and the actors who take
 *  part. */
export interface JourneyTask {
  kind: 'task';
  /** The text before the first colon. */
  name: Label;
  /** The text between the first and second colon, as written. Absent when
   *  the line has no colon after the name, or nothing between the colons. */
  score?: Label;
  /** The actors after the second colon, split at commas, none empty. */
  actors: Label[];
  span: Span;
}

/** Any journey statement. */
export type JourneyStatement =
  | JourneyTitle
  | JourneySection
  | JourneyTask
  | FlowAccessibility
  | FlowComment;

/** A user journey (`journey`). */
export interface JourneyDiagram extends DiagramBase {
  type: 'journey';
  /** The statements, in source order. */
  body: JourneyStatement[];
}

export function parseJourney(src: Source, sc: Scan): JourneyDiagram {
  const t = src.text;
  const directives: Span[] = [...sc.directives];
  const body: JourneyStatement[] = [];
  headerRest(src, sc);

  /** The non-empty parts of `[a, b)` between commas. */
  const commas = (a: number, b: number): Label[] => {
    const out: Label[] = [];
    let from = a;
    for (let i = a; i <= b; i++) {
      if (i < b && t[i] !== ',') continue;
      const l = labelIn(src, from, i);
      if (l.text) out.push(l);
      from = i + 1;
    }
    return out;
  };

  eachLine(
    src,
    sc,
    directives,
    st => {
      body.push(st);
    },
    (a, b) => {
      const acc = common(src, a, b, 'acctitle accdescr');
      if (acc) {
        body.push(acc as FlowAccessibility);
        return;
      }
      const head = heading(src, a, b);
      if (head) {
        body.push(head);
        return;
      }
      const first = t.slice(a, b).indexOf(':');
      const nameEnd = first < 0 ? b : a + first;
      const name = labelIn(src, a, nameEnd);
      if (!name.text) {
        invalid(src, a, b, 'journey', 'no task name');
        return;
      }
      const task: JourneyTask = {
        kind: 'task',
        name,
        actors: [],
        span: span(src, a, b),
      };
      if (first >= 0) {
        const second = t.slice(nameEnd + 1, b).indexOf(':');
        const scoreEnd = second < 0 ? b : nameEnd + 1 + second;
        const score = labelIn(src, nameEnd + 1, scoreEnd);
        if (score.text) task.score = score;
        if (second >= 0) task.actors = commas(scoreEnd + 1, b);
      }
      body.push(task);
    }
  );

  return {
    type: 'journey',
    ...base(src, sc, directives),
    body,
  };
}
