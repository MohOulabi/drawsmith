/**
 * The timeline parser (`timeline`).
 *
 * The header may carry a direction (`LR` or `TD`). Every body line is one of
 * `title <text>`, `section <text>`, a time period with its events
 * (`2004 : Facebook : Google`), or a line that starts with a colon and adds
 * events to the last time period. A line is split at each colon that is
 * followed by a space or ends the line, so a time such as `10:30` stays
 * whole; a period holding a colon with no blank after it before anything
 * but a digit (`2024:Launch`) is read whole with an `unspaced-colon`
 * warning. Each line is looked at once, so the parser is linear.
 */

import type { SectionStatement, TitleStatement } from './headings';
import { heading, isBlank, labelIn } from './headings';
import { base, common, eachLine, invalid } from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import { excerpt, skipSpace, span, warn } from './source';
import type {
  DiagramBase,
  FlowAccessibility,
  FlowComment,
  Label,
  Span,
} from './types';

/** `title History of Social Media`: the diagram's title. */
export type TimelineTitle = TitleStatement;

/** `section 17th-20th century`: a group of the time periods after it, up
 *  to the next section. */
export type TimelineSection = SectionStatement;

/** `2004 : Facebook : Google`: a time period and the events on that line. */
export interface TimelinePeriod {
  kind: 'period';
  /** The text before the first colon that ends a word. */
  label: Label;
  /** The events written after it, in order. May be none. */
  events: Label[];
  span: Span;
}

/** `: another event`: events for the last time period, on a line of their
 *  own. */
export interface TimelineEvents {
  kind: 'events';
  /** The index, among the diagram's time periods in source order, of the
   *  one the events belong to. */
  period: number;
  events: Label[];
  span: Span;
}

/** Any timeline statement. */
export type TimelineStatement =
  | TimelineTitle
  | TimelineSection
  | TimelinePeriod
  | TimelineEvents
  | FlowAccessibility
  | FlowComment;

/** A timeline (`timeline`). */
export interface TimelineDiagram extends DiagramBase {
  type: 'timeline';
  /** The direction on the header line, when there is one: `LR` (periods
   *  along a row, Mermaid's default) or `TD` (periods down a column). */
  direction?: { value: 'LR' | 'TD'; span: Span };
  /** The statements, in source order. */
  body: TimelineStatement[];
}

export function parseTimeline(src: Source, sc: Scan): TimelineDiagram {
  const t = src.text;
  const directives: Span[] = [...sc.directives];
  const body: TimelineStatement[] = [];
  let periods = 0;
  let direction: TimelineDiagram['direction'];

  const h = sc.header as NonNullable<Scan['header']>;
  const rest = t.slice(h.restStart, h.restEnd).trim();
  if (rest) {
    const value = rest.toUpperCase();
    const at = span(src, skipSpace(t, h.restStart, h.restEnd), h.restEnd);
    if (value === 'LR' || value === 'TD') direction = { value, span: at };
    else
      warn(
        src,
        'invalid-line',
        'warning',
        `Text after the header was skipped: "${excerpt(rest)}". A timeline's header takes LR or TD.`,
        at
      );
  }

  const label = (a: number, b: number): Label => labelIn(src, a, b);

  /** The non-empty parts of `[a, b)` between the colons that are followed
   *  by a blank or the end of the line. */
  const parts = (a: number, b: number): Label[] => {
    const out: Label[] = [];
    let from = a;
    for (let i = a; i <= b; i++) {
      if (i < b && !(t[i] === ':' && (i + 1 === b || isBlank(t[i + 1]))))
        continue;
      const l = label(from, i);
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
      if (t[a] === ':' && (a + 1 === b || isBlank(t[a + 1]))) {
        if (periods === 0) {
          invalid(
            src,
            a,
            b,
            'timeline',
            'events with no time period before them'
          );
          return;
        }
        body.push({
          kind: 'events',
          period: periods - 1,
          events: parts(a + 1, b),
          span: span(src, a, b),
        });
        return;
      }
      const [first, ...events] = parts(a, b);
      // A line holding only colons has no period to name.
      if (!first) {
        invalid(src, a, b, 'timeline', 'no time period');
        return;
      }
      // `2024:Launch` stays one period, as the rule says, but the author
      // most likely meant a period and an event. A colon before a digit,
      // as in `10:30`, is a time.
      for (let i = first.span.start; i < first.span.end - 1; i++) {
        const c = t[i + 1] as string;
        if (t[i] !== ':' || isBlank(c) || (c >= '0' && c <= '9')) continue;
        warn(
          src,
          'unspaced-colon',
          'warning',
          `The colon in "${excerpt(first.text)}" has no blank after it, so the line was read as one time period. Put a blank after the colon to start an event there.`,
          span(src, i, i + 1)
        );
        break;
      }
      periods++;
      body.push({
        kind: 'period',
        label: first,
        events,
        span: span(src, a, b),
      });
    }
  );

  return {
    type: 'timeline',
    ...base(src, sc, directives),
    ...(direction ? { direction } : {}),
    body,
  };
}
