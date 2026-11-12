/**
 * The mind map parser (`mindmap`).
 *
 * Every line is a node, an `::icon(...)` or a `:::class` line for the node
 * before it. Nesting comes from indentation alone: a node's parent is the
 * nearest node before it that is indented less, as Mermaid reads it, so
 * uneven indentation still gives every node one parent. That nearest node
 * is kept on a stack of open ancestors, popped as lines come back out, so
 * each line is pushed and popped once and the parser stays linear. A
 * quoted label may run over several lines; it is read to its closing
 * quote, at most 32 lines on.
 */
import { base, eachLine, find, headerRest, invalid } from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import { lineAt, skipSpace, span, trimEndAt, warn } from './source';
import type {
  Label,
  MindmapDiagram,
  MindmapNode,
  MindmapShape,
  MindmapStatement,
} from './types';

/** How far a tab indents: to the next multiple of this. */
const TAB = 4;
/** The most lines a quoted label may span. */
const MAX_LABEL_LINES = 32;

/** The shapes, by opener; longer openers first. */
const SHAPES: [string, string, MindmapShape][] = [
  ['((', '))', 'circle'],
  ['))', '((', 'bang'],
  ['{{', '}}', 'hexagon'],
  ['[', ']', 'square'],
  ['(', ')', 'rounded'],
  [')', '(', 'cloud'],
];

export function parseMindmap(src: Source, sc: Scan): MindmapDiagram {
  const t = src.text;
  const directives = [...sc.directives];
  const body: MindmapStatement[] = [];
  /** Open ancestors: indentation and node index, indentation rising. */
  const open: [number, number][] = [];
  let nodes = 0;
  let sawTab = false;
  let sawSpace = false;
  let mixed = false;
  /** Lines before this offset belong to a label already read. */
  let skipTo = 0;
  /** Streaming: a label still open at the end; nothing after it is read. */
  let held = false;

  headerRest(src, sc);

  /** The indentation of the line whose text starts at `a`, in columns. */
  const indentOf = (a: number): number => {
    let s = a;
    while (s > 0 && (t[s - 1] === ' ' || t[s - 1] === '\t')) s--;
    let col = 0;
    for (let i = s; i < a; i++)
      if (t[i] === '\t') {
        sawTab = true;
        col = Math.floor(col / TAB) * TAB + TAB;
      } else {
        sawSpace = true;
        col++;
      }
    if (sawTab && sawSpace && !mixed) {
      mixed = true;
      warn(
        src,
        'mixed-indentation',
        'info',
        'Some lines are indented with tabs and some with spaces; a tab was read as reaching the next multiple of four columns.',
        span(src, s, a)
      );
    }
    return col;
  };

  /** A label from `[a, b)`: one quoted string, or the text as it is. */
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
   * A label that opens with a quote at `q` and does not close on its line:
   * read on to the line holding the closing quote and `close`. Returns the
   * label and where the node ends, `held` when streaming and the end of
   * the text came first, or null when it never closes.
   */
  const longLabel = (
    q: number,
    close: string
  ): { label: Label; end: number; lineEnd: number } | 'held' | null => {
    const markdown = t[q + 1] === '`';
    const quote = markdown ? '`"' : '"';
    const first = span(src, q, q).line;
    const last = Math.min(sc.to, first + MAX_LABEL_LINES);
    for (let n = first; n < last; n++) {
      const l = lineAt(src, n);
      const at = find(t, quote, l.start, l.end);
      if (at < 0) continue;
      const after = skipSpace(t, at + quote.length, l.end);
      const end = t.startsWith(close, after) ? after + close.length : after;
      const from = q + (markdown ? 2 : 1);
      return {
        label: {
          text: t.slice(from, at),
          quote: markdown ? 'markdown' : 'double',
          span: span(src, from, at),
        },
        end,
        lineEnd: trimEndAt(t, end, l.end),
      };
    }
    return src.streaming && sc.reachesEnd && last >= sc.to ? 'held' : null;
  };

  const lastNode = (a: number, b: number, what: string): number | null => {
    if (nodes > 0) return nodes - 1;
    invalid(src, a, b, 'mind map', `${what} with no node before it`);
    return null;
  };

  const addNode = (node: Omit<MindmapNode, 'parent'>): void => {
    while (
      open.length > 0 &&
      (open[open.length - 1] as [number, number])[0] >= node.indent
    )
      open.pop();
    const up = open[open.length - 1];
    const out: MindmapNode = up ? { ...node, parent: up[1] } : node;
    if (!up && nodes > 0)
      warn(
        src,
        'second-root',
        'warning',
        'A mind map has one root, and this node is not indented under it; Mermaid rejects the diagram. It was read as the root of a tree of its own.',
        node.span
      );
    open.push([node.indent, nodes]);
    nodes++;
    body.push(out);
  };

  eachLine(
    src,
    sc,
    directives,
    st => {
      if (!held && st.span.start >= skipTo) body.push(st);
    },
    (a, b) => {
      if (held || a < skipTo) return;
      // `::icon(...)` and `:::class` decorate the node before them.
      if (t.startsWith('::icon(', a)) {
        const node = lastNode(a, b, 'an icon');
        if (node === null) return;
        const close = t[b - 1] === ')' ? b - 1 : b;
        if (close === b)
          warn(
            src,
            'unclosed-bracket',
            'warning',
            'An "::icon(" is never closed with ")"; it was closed at the end of the line.',
            span(src, a, b)
          );
        body.push({
          kind: 'icon',
          node,
          text: t.slice(a + 7, close).trim(),
          span: span(src, a, b),
        });
        return;
      }
      if (t.startsWith(':::', a)) {
        const node = lastNode(a, b, 'a class');
        if (node === null) return;
        body.push({
          kind: 'class',
          node,
          names: t
            .slice(a + 3, b)
            .split(/\s+/)
            .filter(Boolean),
          span: span(src, a, b),
        });
        return;
      }

      const indent = indentOf(a);
      // The shape opens at the first bracket; what is before it is the id.
      let i = a;
      let shape: (typeof SHAPES)[number] | undefined;
      while (i < b && !shape) {
        const c = t[i];
        if (c === '[' || c === '(' || c === ')' || t.startsWith('{{', i))
          shape = SHAPES.find(s => t.startsWith(s[0], i));
        if (!shape) i++;
      }
      if (!shape) {
        addNode({
          kind: 'node',
          label: labelIn(a, b),
          shape: 'default',
          indent,
          span: span(src, a, b),
        });
        return;
      }
      const [opener, closer, name] = shape;
      const idEnd = trimEndAt(t, a, i);
      const id =
        idEnd > a ? { id: t.slice(a, idEnd), idSpan: span(src, a, idEnd) } : {};
      const from = i + opener.length;
      let label: Label;
      let end = b;
      if (t.startsWith(closer, b - closer.length) && b - closer.length >= from)
        label = labelIn(from, b - closer.length);
      else {
        const q = skipSpace(t, from, b);
        const closeAt = t.slice(from, b).lastIndexOf(closer);
        if (t[q] === '"' && find(t, '"', q + 1, b) < 0) {
          const long = longLabel(q, closer);
          if (long === 'held') {
            held = true;
            return;
          }
          if (!long) {
            warn(
              src,
              'unterminated-string',
              'warning',
              'A quoted label is never closed; its line was skipped.',
              span(src, a, b)
            );
            return;
          }
          label = long.label;
          end = long.end;
          skipTo = long.lineEnd + 1;
          if (long.lineEnd > end)
            invalid(src, end, long.lineEnd, 'mind map', 'text after the node');
        } else if (closeAt >= 0) {
          label = labelIn(from, from + closeAt);
          end = from + closeAt + closer.length;
          invalid(src, end, b, 'mind map', 'text after the node');
        } else {
          warn(
            src,
            'unclosed-bracket',
            'warning',
            `A "${opener}" is never closed with "${closer}"; it was closed at the end of the line.`,
            span(src, i, b)
          );
          label = labelIn(from, b);
        }
      }
      addNode({
        kind: 'node',
        ...id,
        label,
        shape: name,
        indent,
        span: span(src, a, end),
      });
    }
  );

  return { type: 'mindmap', ...base(src, sc, directives), body };
}
