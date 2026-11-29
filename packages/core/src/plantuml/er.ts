/**
 * A PlantUML entity relationship diagram (its information engineering
 * notation: `entity` blocks and crow's foot lines) to a document. The
 * lines are read into the tree the Mermaid reader's ER adapter takes, which
 * makes each entity a node with one compartment of aligned rows and each
 * relationship an edge with a crow's foot at each end, dashed when it is
 * not identifying. What only PlantUML has is settled here: the `--`
 * separator, `<<PK>>` and `<<FK>>` marks, ends that are not crow's feet,
 * notes and colours.
 *
 * Ids: an entity keeps its name (the name after `as` when there is one);
 * relationships are `link:<n>`, notes `note:<n>` and the lines tying them
 * `note-link:<n>`.
 */

import { erToDoc } from '../mermaid/er';
import type { Warnings } from '../mermaid/warnings';
import type {
  ErAttribute,
  ErCardinality,
  ErDiagram,
  ErStatement,
  Label,
  Span,
} from '../mermaid-parser';
import type { ArrowHead, DiagramDoc, NodeStyle } from '../model/types';
import type { Walk } from './common';
import { invalid, NAME, next, once, shared, until } from './common';
import { plainText, toLabel, unquote } from './labels';
import { readLink } from './links';
import type { Line } from './source';
import { sub } from './span';
import type { LinkStyle } from './style';
import { mergeStyles, readInline, skinStyle } from './style';

const END = /"[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*/uy;
const DECL = new RegExp(
  `^(?:entity|table)\\s+(${NAME})(?:\\s+as\\s+(${NAME}))?\\s*((?:<<[^>]*>>\\s*)*)(#\\S+)?\\s*(\\{)?\\s*$`,
  'iu'
);
const NOTE =
  /^note\s+(left|right|top|bottom)\s+of\s+(\S+?)\s*(#\S+)?\s*(?::(.*))?$/i;

/** Each crow's foot as written at either end. */
const CROW: Record<string, ErCardinality> = {
  '||': 'one',
  '|o': 'zeroOrOne',
  'o|': 'zeroOrOne',
  '}o': 'zeroOrMany',
  'o{': 'zeroOrMany',
  '}|': 'oneOrMany',
  '|{': 'oneOrMany',
};

/** A plain end mark, for a line in an ER diagram that is not a crow's
 *  foot. */
function plainHead(mark: string): ArrowHead {
  return mark === '>' || mark === '<' ? 'solid' : 'none';
}

export function plantErToDoc(w: Walk, warnings: Warnings): DiagramDoc {
  const { say } = w;
  const body: ErStatement[] = [];
  const styles = new Map<string, NodeStyle>();
  /** Ends that are not crow's feet, by relationship, to put in place of
   *  the tree's. */
  const heads = new Map<number, { from?: ArrowHead; to?: ArrowHead }>();
  const styleOf = new Map<number, LinkStyle>();
  const notes: { text: string; target: string; at: Span }[] = [];
  let relations = 0;
  let depth = 0;
  const label = (raw: string, at: Span): Label => toLabel(say, raw, at);

  const attribute = (line: Line): ErAttribute | undefined => {
    let t = line.text;
    const keys: string[] = [];
    const other: string[] = [];
    t = t.replace(/<<\s*([^>]*?)\s*>>/g, (_, s: string) => {
      const k = s.toUpperCase();
      if (k === 'PK' || k === 'FK' || k === 'UK') keys.push(k);
      else other.push(s);
      return '';
    });
    t = t.replace(/\s+/g, ' ').trim();
    if (!t) return undefined;
    const m = /^(\*?\s*[^:]+?)\s*(?::\s*(.*))?$/.exec(t);
    const name = (m?.[1] ?? t).replace(/^\*\s+/, '*');
    const type = (m?.[2] ?? '').trim();
    return {
      type: plainText(say, type, line.span),
      name: plainText(say, name, line.span),
      keys,
      ...(other.length
        ? { comment: plainText(say, other.join(', '), line.span) }
        : {}),
      span: line.span,
    };
  };

  for (let line = next(w); line; line = next(w)) {
    const t = line.text;
    if (shared(w, line)) continue;

    const decl = DECL.exec(t);
    if (decl) {
      const [, rawName = '', alias, stereos, colour, open] = decl;
      const shown = unquote(rawName);
      const id = alias !== undefined ? unquote(alias) : shown;
      const at = t.indexOf(alias ?? rawName, 6);
      const attributes: ErAttribute[] = [];
      if (open) {
        for (const l of until(w, /^\}\s*$/, line, 'entity')) {
          if (/^(?:--|\.\.|==|__)(?:.*(?:--|\.\.|==|__))?$/.test(l.text)) {
            once(
              w,
              'separator',
              'unsupported-feature',
              'A separator line in an entity is not kept: its rows are drawn as one list.',
              l.span
            );
            continue;
          }
          const a = attribute(l);
          if (a) attributes.push(a);
        }
      }
      if (stereos?.trim())
        once(
          w,
          'entity-stereo',
          'unsupported-feature',
          'An entity stereotype is not drawn; the entity is.',
          line.span
        );
      if (colour) styles.set(id, readInline(colour, line.span, say, w.styled));
      body.push({
        kind: 'entity',
        id,
        idSpan: sub(line, at, at + (alias ?? rawName).length),
        ...(shown !== id ? { alias: label(shown, line.span) } : {}),
        classes: [],
        attributes,
        body: open !== undefined,
        closed: true,
        span: line.span,
      });
      continue;
    }

    if (/^(?:package|namespace|rectangle|together)\b.*\{\s*$/i.test(t)) {
      depth++;
      once(
        w,
        'er-package',
        'unsupported-feature',
        'A package in an entity diagram is not kept; its entities are read as if outside it.',
        line.span
      );
      continue;
    }
    if (t === '}') {
      if (depth > 0) depth--;
      else
        say(
          'unexpected-end',
          'warning',
          'This "}" closes nothing; it was skipped.',
          line.span
        );
      continue;
    }

    const note = NOTE.exec(t);
    if (note) {
      const text =
        note[4] !== undefined
          ? note[4].trim()
          : until(w, /^end\s*note\b|^endnote\b/i, line, 'note')
              .map(l => l.text)
              .join('\n');
      notes.push({
        text: plainText(say, text, line.span),
        target: unquote(note[2] as string),
        at: line.span,
      });
      continue;
    }

    const link = readLink(w, line, END);
    if (link) {
      const fromCard = CROW[link.left];
      const toCard = CROW[link.right];
      if (!fromCard || !toCard) {
        once(
          w,
          'er-plain-end',
          'approximate-head',
          "A line end that is not a crow's foot is drawn as a plain end.",
          line.span
        );
        heads.set(relations, {
          ...(fromCard ? {} : { from: plainHead(link.left) }),
          ...(toCard ? {} : { to: plainHead(link.right) }),
        });
      }
      body.push({
        kind: 'relationship',
        from: unquote(link.from),
        fromSpan: link.fromSpan,
        to: unquote(link.to),
        toSpan: link.toSpan,
        fromClasses: [],
        toClasses: [],
        fromCard: fromCard ?? 'one',
        toCard: toCard ?? 'one',
        identifying: !link.dotted,
        arrow: link.arrow,
        ...(link.label?.text
          ? { label: label(link.label.text, link.label.span) }
          : {}),
        span: line.span,
      });
      styleOf.set(relations, link.style);
      relations++;
      continue;
    }
    invalid(w, line, 'entity');
  }
  if (depth > 0)
    say(
      'unclosed-block',
      'info',
      'A package is never closed with "}".',
      (w.lines[w.lines.length - 1] as Line).span
    );

  const tree: ErDiagram = {
    type: 'er',
    keyword: 'er',
    headerSpan: w.lines[0]?.span ?? line0,
    fenced: false,
    directives: [],
    warnings: [],
    body,
  };
  const doc = erToDoc(tree, warnings);
  for (const edge of doc.edges) {
    const i = Number(/^link:(\d+)$/.exec(edge.id)?.[1] ?? -1);
    const h = heads.get(i);
    const s = styleOf.get(i);
    if (h?.from === 'none') delete edge.fromHead;
    else if (h?.from) edge.fromHead = h.from;
    if (h?.to) edge.toHead = h.to;
    if (s?.style) edge.style = s.style;
    if (s?.hidden) edge.hidden = true;
  }
  const skin = skinStyle(w.skin, 'entity');
  const hasSkin = Object.keys(skin).length > 0;
  for (const n of doc.nodes) {
    const s = mergeStyles(hasSkin ? skin : undefined, styles.get(n.id));
    if (s) n.style = mergeStyles(n.style, s);
  }
  const ids = new Set(doc.nodes.map(n => n.id));
  notes.forEach((n, i) => {
    const id = `note:${i}`;
    doc.nodes.push({ id, label: n.text, shape: 'note' });
    if (ids.has(n.target))
      doc.edges.push({
        id: `note-link:${i}`,
        from: id,
        to: n.target,
        toHead: 'none',
        dash: true,
      });
    else
      say(
        'unknown-target',
        'warning',
        `The note is for "${n.target}", which is not an entity in the diagram; it stands alone.`,
        n.at
      );
  });
  return doc;
}

const line0: Span = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
