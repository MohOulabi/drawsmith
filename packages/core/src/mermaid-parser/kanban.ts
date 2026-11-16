/**
 * The kanban parser (`kanban`).
 *
 * Every line is a node read as the mind map's lines are: an optional id,
 * then a label, bare or in brackets, then an optional `@{ key: value }`
 * block of card metadata that may run over several lines. Indentation
 * tells columns from cards: the first node's indentation is the column
 * level, a node at that level is a column, and a node indented more is a
 * card of the last column. A node indented less than the first is a
 * column too, and a card nested under a card is a card of the same column;
 * both are said. Each line is looked at once, and a metadata block is read
 * to its closing brace, at most 32 lines on, so the parser is linear.
 */
import { indentReader } from './indent';
import { base, eachLine, find, headerRest, invalid } from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import {
  excerpt,
  isJunk,
  lineAt,
  skipSpace,
  span,
  trimEndAt,
  warn,
} from './source';
import type {
  DiagramBase,
  FlowAccessibility,
  FlowComment,
  Label,
  Prop,
  Span,
} from './types';

/** A column or a card, with the metadata after it. */
export interface KanbanItem {
  /** A column, or a card of the column before it. */
  kind: 'column' | 'card';
  /** The id written before the brackets, or the whole line when it is bare
   *  and has no blanks. Absent: none. */
  id?: string;
  idSpan?: Span;
  /** The text in the brackets, or the bare line. */
  label: Label;
  /** The `key: value` pairs of an `@{ }` block, in source order. */
  props: Prop[];
  /** How many columns of indentation the line has. */
  indent: number;
  span: Span;
}

/** Any kanban statement. */
export type KanbanStatement = KanbanItem | FlowAccessibility | FlowComment;

/** A kanban board (`kanban`). */
export interface KanbanDiagram extends DiagramBase {
  type: 'kanban';
  /** The statements, in source order. */
  body: KanbanStatement[];
}

/** The most lines a metadata block may span. */
const MAX_META_LINES = 32;

/** The delimiters Mermaid reads round a label, by opener; longer openers
 *  first. They all draw the same, so only the closer matters here. */
const BRACKETS: [string, string][] = [
  ['((', '))'],
  ['))', '(('],
  ['{{', '}}'],
  ['[', ']'],
  ['(', ')'],
  [')', '('],
];

/** Whether `s` holds a character no id may. */
function hasJunk(s: string): boolean {
  for (let i = 0; i < s.length; i++) if (isJunk(s.charCodeAt(i))) return true;
  return false;
}

export function parseKanban(src: Source, sc: Scan): KanbanDiagram {
  const t = src.text;
  const directives = [...sc.directives];
  const body: KanbanStatement[] = [];
  const indentOf = indentReader(src);
  /** The indentation of the first node: the column level. */
  let level: number | undefined;
  /** The indentation of the last node, and whether it was a card. */
  let last: { indent: number; card: boolean } | undefined;
  /** Lines before this offset belong to a block already read. */
  let skipTo = 0;
  /** Streaming: a block still open at the end; nothing after it is read. */
  let held = false;

  const labelIn = (a: number, b: number): Label => {
    const s = skipSpace(t, a, b);
    const e = trimEndAt(t, s, b);
    if (t[s] === '"' && e - s >= 2 && t[e - 1] === '"') {
      if (t[s + 1] === '`' && e - s >= 4 && t[e - 2] === '`')
        return {
          text: t.slice(s + 2, e - 2),
          quote: 'markdown',
          span: span(src, s + 2, e - 2),
        };
      return {
        text: t.slice(s + 1, e - 1),
        quote: 'double',
        span: span(src, s + 1, e - 1),
      };
    }
    return { text: t.slice(s, e), quote: 'none', span: span(src, s, e) };
  };

  /**
   * The offset of the `}` that closes the block whose text starts at
   * `from`, looking at most `MAX_META_LINES` lines on, or -1 when there is
   * none or another block starts first, or `held` when streaming and the text ended first. A brace
   * inside quotes does not close it.
   */
  const closeOf = (from: number): number | 'held' => {
    const first = span(src, from, from).line - 1;
    const last = Math.min(sc.to, first + MAX_META_LINES);
    const limit = lineAt(src, last - 1).end;
    let quote = '';
    for (let i = from; i < limit; i++) {
      const c = t[i] as string;
      if (c === '\n') quote = '';
      else if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '}') return i;
      // A block that starts on a later line is not part of this one.
      else if (c === '@' && t[i + 1] === '{') return -1;
    }
    return src.streaming && sc.reachesEnd && last >= sc.to ? 'held' : -1;
  };

  /**
   * The `key: value` pairs in `[a, b)`, split at commas and line breaks
   * outside quotes. Both kinds of quote hold a value, which is read without
   * them.
   */
  const pairs = (a: number, b: number): Prop[] => {
    const out: Prop[] = [];
    let quote = '';
    let from = a;
    for (let i = a; i <= b; i++) {
      const c = i < b ? (t[i] as string) : ',';
      if (c === '\n') quote = '';
      if (quote) {
        if (c === quote) quote = '';
        if (i < b) continue;
      } else if ((c === '"' || c === "'") && i < b) {
        quote = c;
        continue;
      }
      if (c !== ',' && c !== '\n') continue;
      const s = skipSpace(t, from, i);
      const e = trimEndAt(t, s, i);
      from = i + 1;
      if (s === e) continue;
      const colon = find(t, ':', s, e);
      if (colon < 0) {
        warn(
          src,
          'invalid-line',
          'warning',
          `Not a key and value in the metadata: "${excerpt(t.slice(s, e))}"; it was skipped.`,
          span(src, s, e)
        );
        continue;
      }
      const ke = trimEndAt(t, s, colon);
      const key = t.slice(s, ke).replace(/^(["'])(.*)\1$/, '$2');
      const vs = skipSpace(t, colon + 1, e);
      let value = t.slice(vs, e);
      const quoted =
        value.length >= 2 &&
        (value[0] === '"' || value[0] === "'") &&
        value.endsWith(value[0] as string);
      if (quoted) value = value.slice(1, -1);
      out.push({ key, value, quoted, span: span(src, s, e) });
    }
    return out;
  };

  headerRest(src, sc);

  eachLine(
    src,
    sc,
    directives,
    st => {
      if (!held && st.span.start >= skipTo) body.push(st);
    },
    (a, b) => {
      if (held || a < skipTo) return;
      const indent = indentOf(a);

      // The metadata block starts at the first `@{` and may run on.
      let props: Prop[] = [];
      let headEnd = b;
      let lineEnd = b;
      const at = find(t, '@{', a, b);
      if (at >= 0) {
        const close = closeOf(at + 2);
        if (close === 'held') {
          held = true;
          return;
        }
        headEnd = trimEndAt(t, a, at);
        if (close < 0)
          warn(
            src,
            'unclosed-block',
            'warning',
            'An "@{" block is never closed with "}"; the node was kept without its metadata.',
            span(src, at, b)
          );
        else {
          props = pairs(at + 2, close);
          const rest = skipSpace(t, close + 1, t.length);
          const l = span(src, close, close);
          const end = lineAt(src, l.line - 1).end;
          lineEnd = end;
          skipTo = end + 1;
          if (skipSpace(t, close + 1, end) < end)
            invalid(src, rest, end, 'kanban', 'text after the metadata');
        }
      }

      // The label opens at the first bracket; what is before it is the id.
      let i = a;
      let bracket: [string, string] | undefined;
      while (i < headEnd && !bracket) {
        const c = t[i];
        if (c === '[' || c === '(' || c === ')' || t.startsWith('{{', i))
          bracket = BRACKETS.find(s => t.startsWith(s[0], i));
        if (!bracket) i++;
      }
      let id: string | undefined;
      let idSpan: Span | undefined;
      let label: Label;
      let end = headEnd;
      if (!bracket) {
        label = labelIn(a, headEnd);
        if (label.text === '') {
          invalid(src, a, b, 'kanban', 'a node with no text');
          return;
        }
        // A bare line is its own id when it is one word.
        if (
          label.quote === 'none' &&
          label.text !== '' &&
          !/\s/.test(label.text) &&
          !hasJunk(label.text)
        ) {
          id = label.text;
          idSpan = label.span;
        }
      } else {
        const [opener, closer] = bracket;
        const idEnd = trimEndAt(t, a, i);
        if (idEnd > a && !hasJunk(t.slice(a, idEnd))) {
          id = t.slice(a, idEnd);
          idSpan = span(src, a, idEnd);
        }
        const from = i + opener.length;
        const q = skipSpace(t, from, headEnd);
        const quoteEnd = t[q] === '"' ? find(t, '"', q + 1, headEnd) : -1;
        const after =
          quoteEnd >= 0 ? skipSpace(t, quoteEnd + 1, headEnd) : headEnd;
        if (quoteEnd >= 0 && t.startsWith(closer, after)) {
          label = labelIn(from, quoteEnd + 1);
          end = after + closer.length;
        } else if (
          t.startsWith(closer, headEnd - closer.length) &&
          headEnd - closer.length >= from
        )
          label = labelIn(from, headEnd - closer.length);
        else {
          const closeAt = find(t, closer, from, headEnd);
          if (closeAt >= 0) {
            label = labelIn(from, closeAt);
            end = closeAt + closer.length;
            invalid(src, end, headEnd, 'kanban', 'text after the node');
          } else {
            warn(
              src,
              'unclosed-bracket',
              'warning',
              `A "${opener}" is never closed with "${closer}"; it was closed at the end of the line.`,
              span(src, i, headEnd)
            );
            label = labelIn(from, headEnd);
          }
        }
      }

      let kind: KanbanItem['kind'] = 'column';
      if (level === undefined) level = indent;
      else if (indent > level) kind = 'card';
      else if (indent < level)
        warn(
          src,
          'invalid-line',
          'warning',
          'This node is indented less than the first column; Mermaid rejects the diagram. It was read as a column.',
          span(src, a, end)
        );
      if (kind === 'card' && last?.card && indent > last.indent)
        warn(
          src,
          'flattened-nesting',
          'warning',
          'A card nested under a card is a card of the same column; a board has no cards inside cards.',
          span(src, a, end)
        );
      last = { indent, card: kind === 'card' };

      body.push({
        kind,
        ...(id !== undefined ? { id, idSpan: idSpan as Span } : {}),
        label,
        props,
        indent,
        span: span(src, a, Math.max(end, lineEnd)),
      });
    }
  );

  return { type: 'kanban', ...base(src, sc, directives), body };
}
