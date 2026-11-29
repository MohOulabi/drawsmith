/**
 * PlantUML mind maps (`@startmindmap`) and work breakdown structures
 * (`@startwbs`) to documents. Both write a tree as lines of `*`, `+` or
 * `-` marks, one more mark for each level, or as single marks indented
 * the Markdown way. A mind map is read into the tree the Mermaid reader's
 * mind map adapter takes and drawn round its root; a work breakdown is a
 * `free` document laid out as a tree, each item a box joined to its
 * parent.
 *
 * Ids: every item is `node:<n>` and the line to it from its parent
 * `link:<n>`, counted in source order, as for a Mermaid mind map whose
 * nodes name no id.
 */

import { mindmapToDoc } from '../mermaid/mindmap';
import type { Warnings } from '../mermaid/warnings';
import type { MindmapDiagram, MindmapNode, Span } from '../mermaid-parser';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  NodeStyle,
} from '../model/types';
import type { Walk } from './common';
import { invalid, next, once, shared } from './common';
import { plainText, toLabel } from './labels';
import { mergeStyles, readInline, skinStyle } from './style';

/** One item of the tree as written. */
interface Item {
  depth: number;
  /** Set by `-` marks, `<` in a work breakdown, or `left side`. */
  left: boolean;
  /** `_` after the marks: no box round the words. */
  boxless: boolean;
  style?: NodeStyle;
  text: string;
  span: Span;
  parent?: number;
}

const ITEM = /^([*+-]+)(?:\[(#[^\]]*)\])?([<>])?(_)?\s*(.*)$/;

/** Reads the items, with their parents. */
function readItems(w: Walk, what: string): Item[] {
  const { say } = w;
  const items: Item[] = [];
  let leftSide = false;
  const marks: { mark: string; column: number; line: number }[] = [];
  for (let line = next(w); line; line = next(w)) {
    const t = line.text;
    if (shared(w, line)) continue;
    if (/^left\s+side$/i.test(t)) {
      leftSide = true;
      continue;
    }
    if (/^right\s+side$/i.test(t)) {
      leftSide = false;
      continue;
    }
    const m = ITEM.exec(t);
    if (!m) {
      invalid(w, line, what);
      continue;
    }
    const [, run = '', colour, side, boxless, rest = ''] = m;
    let text = rest;
    if (text.startsWith(':') && !text.endsWith(';')) {
      // `:` starts words over several lines, up to one ending in `;`.
      for (;;) {
        const more = next(w);
        if (!more) {
          say(
            'unclosed-block',
            'info',
            'These words never end with ";"; they were ended at the end of the diagram.',
            line.span
          );
          break;
        }
        text += `\n${more.text}`;
        if (more.text.endsWith(';')) break;
      }
    }
    if (text.startsWith(':')) text = text.slice(1).replace(/;$/, '');
    marks.push({ mark: run, column: line.span.column, line: items.length });
    const item: Item = {
      depth: run.length,
      left: leftSide || run.startsWith('-') || side === '<',
      boxless: boxless !== undefined,
      text,
      span: line.span,
    };
    if (colour) {
      const s = readInline(colour, line.span, say, w.styled);
      if (Object.keys(s).length) item.style = s;
    }
    items.push(item);
  }
  // Single marks indented the Markdown way: the depth is the indentation.
  if (
    marks.length > 1 &&
    marks.every(m => m.mark.length === 1) &&
    marks.some(m => m.column > 1)
  ) {
    const columns: number[] = [];
    for (const m of marks) {
      while (
        columns.length &&
        (columns[columns.length - 1] as number) > m.column
      )
        columns.pop();
      if (!columns.length || (columns[columns.length - 1] as number) < m.column)
        columns.push(m.column);
      (items[m.line] as Item).depth = columns.length;
    }
  }
  // Parents: the nearest item before that is shallower.
  const open: number[] = [];
  items.forEach((item, i) => {
    while (
      open.length &&
      (items[open[open.length - 1] as number] as Item).depth >= item.depth
    )
      open.pop();
    const up = open[open.length - 1];
    if (up !== undefined) {
      item.parent = up;
      if (item.depth > (items[up] as Item).depth + 1)
        say(
          'second-root',
          'info',
          'This line is more than one level deeper than the one it belongs to; it was read as its child.',
          item.span
        );
    } else if (i > 0)
      say(
        'second-root',
        'warning',
        'A second root: this line is no deeper than the first one, so it starts a tree of its own.',
        item.span
      );
    open.push(i);
  });
  return items;
}

export function plantMindmapToDoc(w: Walk, warnings: Warnings): DiagramDoc {
  const items = readItems(w, 'mind map');
  const body: MindmapNode[] = items.map(item => ({
    kind: 'node',
    label: toLabel(w.say, item.text, item.span),
    shape: item.boxless ? 'default' : 'rounded',
    indent: item.depth,
    ...(item.parent !== undefined ? { parent: item.parent } : {}),
    span: item.span,
  }));
  const tree: MindmapDiagram = {
    type: 'mindmap',
    keyword: 'mindmap',
    headerSpan: items[0]?.span ?? line0,
    fenced: false,
    directives: [],
    warnings: [],
    body,
  };
  const doc = mindmapToDoc(tree, warnings);
  paint(w, doc.nodes, items, 'node');
  // PlantUML grows every branch to the right unless a line says left.
  const left = items.findIndex((it, i) => i > 0 && it.left);
  if (left < 0) doc.oneSided = true;
  else
    once(
      w,
      'sides',
      'approximate-position',
      'Branches are shared between both sides by layout; which side each was written on is not kept.',
      (items[left] as Item).span
    );
  return doc;
}

export function plantWbsToDoc(w: Walk): DiagramDoc {
  const items = readItems(w, 'work breakdown');
  const nodes: DiagramNode[] = items.map((item, i) => ({
    id: `node:${i}`,
    label: plainText(w.say, item.text, item.span),
    shape: item.boxless ? 'text' : 'rect',
  }));
  const edges: DiagramEdge[] = [];
  items.forEach((item, i) => {
    if (item.parent === undefined) return;
    edges.push({
      id: `link:${edges.length}`,
      from: `node:${item.parent}`,
      to: `node:${i}`,
      toHead: 'none',
    });
  });
  paint(w, nodes, items, 'node');
  const left = items.find((it, i) => i > 0 && it.left);
  if (left)
    once(
      w,
      'sides',
      'approximate-position',
      'A work breakdown is laid out as a tree; which side an item was written on is not kept.',
      left.span
    );
  return { version: 1, kind: 'free', layout: 'tree', nodes, edges };
}

/** Each item's own colour over skinparam's. */
function paint(
  w: Walk,
  nodes: DiagramNode[],
  items: Item[],
  element: string
): void {
  const skin = skinStyle(w.skin, element);
  const base = Object.keys(skin).length ? skin : undefined;
  nodes.forEach((n, i) => {
    // Words with no box round them take no fill from skinparam.
    const s = mergeStyles(
      items[i]?.boxless ? undefined : base,
      items[i]?.style
    );
    if (s) n.style = mergeStyles(n.style, s);
  });
}

const line0: Span = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
