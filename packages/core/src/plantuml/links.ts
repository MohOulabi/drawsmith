/**
 * The lines between elements that class, state, component, deployment,
 * use case and entity diagrams share: two ends, an arrow made of an end
 * mark, a body of dashes or dots (with a colour or a direction inside it)
 * and another end mark, cardinalities in quotes, and a label after a
 * colon.
 */
import type { Span } from '../mermaid-parser';
import type { Walk } from './common';
import { once } from './common';
import type { Line } from './source';
import { sub } from './span';
import type { LinkStyle } from './style';
import { readLinkStyle } from './style';

/** One line read from a statement. */
export interface Link {
  /** The ends as written, quotes and brackets on. */
  from: string;
  to: string;
  fromSpan: Span;
  toSpan: Span;
  /** The marks at each end as written: `<|`, `*`, `o`, `>`, `||`... */
  left: string;
  right: string;
  /** The arrow as written. */
  arrow: string;
  /** Dots rather than dashes. */
  dotted: boolean;
  /** `=` rather than `-`: a bold line. */
  bold: boolean;
  /** A colour, dashes or `hidden` from inside the brackets. */
  style: LinkStyle;
  fromCard?: { text: string; span: Span };
  toCard?: { text: string; span: Span };
  label?: { text: string; span: Span };
}

const LETTER = String.raw`[\p{L}\p{N}_]`;
const LEFT = String.raw`(?:<\||\|o|\|\||\}o|\}\||\(\)|0\)|\*|(?<!${LETTER})o|#|(?<!${LETTER})x|\+|\^|<<|<|\}|0|\(|\))`;
const RIGHT = String.raw`(?:\|>|o\||\|\||o\{|\|\{|\(\)|\(0|>>|\*|o(?!${LETTER})|#|x(?!${LETTER})|\+|\^|>|\{|0|\(|\))`;
const BODY = String.raw`(?:-+|\.+|=+)(?:\[[^\]\n]*\]|up|down|left|right|le|ri|do|u|d|l|r)*(?:-+|\.+|=+)?`;
const ARROW = new RegExp(`(${LEFT})?(${BODY})(${RIGHT})?`, 'uy');
const CARD = /"([^"]*)"\s*/y;
const SPACE = /\s*/y;

/** Reads an end at `at` with `end`, a sticky pattern; the text read. */
function take(re: RegExp, t: string, at: number): string | undefined {
  re.lastIndex = at;
  const m = re.exec(t);
  return m ? m[0] : undefined;
}

/**
 * Reads `A "1" *-- "many" B : label` from a line, the ends matched by
 * `end` (a sticky pattern). Undefined when the line is not a link.
 */
export function readLink(w: Walk, line: Line, end: RegExp): Link | undefined {
  const t = line.text;
  const from = take(end, t, 0);
  if (!from) return undefined;
  let at = from.length;
  at += (take(SPACE, t, at) ?? '').length;
  CARD.lastIndex = at;
  const c1 = CARD.exec(t);
  let fromCard: Link['fromCard'];
  if (c1) {
    fromCard = {
      text: c1[1] as string,
      span: sub(line, at + 1, at + 1 + (c1[1] as string).length),
    };
    at += c1[0].length;
  }
  ARROW.lastIndex = at;
  const a = ARROW.exec(t);
  if (!a) return undefined;
  const arrowAt = at;
  at += a[0].length;
  at += (take(SPACE, t, at) ?? '').length;
  CARD.lastIndex = at;
  const c2 = CARD.exec(t);
  let toCard: Link['toCard'];
  if (c2) {
    toCard = {
      text: c2[1] as string,
      span: sub(line, at + 1, at + 1 + (c2[1] as string).length),
    };
    at += c2[0].length;
  }
  const toAt = at;
  const to = take(end, t, at);
  if (!to) return undefined;
  at += to.length;
  at += (take(SPACE, t, at) ?? '').length;
  let label: Link['label'];
  if (at < t.length) {
    if (t[at] !== ':') return undefined;
    const text = t.slice(at + 1).trim();
    label = { text, span: sub(line, at + 1) };
  }
  const body = a[2] as string;
  const inner = /\[([^\]]*)\]/.exec(body)?.[1];
  const style: LinkStyle =
    inner !== undefined ? readLinkStyle(inner, line.span, w.say, w.styled) : {};
  if (/[a-z]/i.test(body.replace(/\[[^\]]*\]/g, '')))
    once(
      w,
      'direction-hint',
      'unsupported-feature',
      'A direction on a line ("-up->", "-left->") is not kept: layout places the ends. Later ones are not reported.',
      sub(line, arrowAt, arrowAt + a[0].length)
    );
  const bold = body.includes('=');
  if (bold) w.styled.note('a bold line', line.span);
  return {
    from,
    to,
    fromSpan: sub(line, 0, from.length),
    toSpan: sub(line, toAt, toAt + to.length),
    left: a[1] ?? '',
    right: a[3] ?? '',
    arrow: a[0],
    dotted: body.startsWith('.') || style.dash === true,
    bold,
    style,
    ...(fromCard ? { fromCard } : {}),
    ...(toCard ? { toCard } : {}),
    ...(label ? { label } : {}),
  };
}

/** A label's text with a reading mark (`>` or `<` at an end) taken off,
 *  and whether it had one. */
export function readingMark(text: string): { text: string; mark: boolean } {
  const m = /^<\s+(.*)$|^(.*?)\s+>$|^(.*?)\s+<$|^>\s+(.*)$/.exec(text);
  if (!m) return { text, mark: false };
  return { text: (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim(), mark: true };
}
