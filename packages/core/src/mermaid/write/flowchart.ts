/**
 * A document as a Mermaid flowchart.
 *
 * Nodes are declared first, in document order, each with its shape and
 * label, so reading the text back gives the same order. Subgraphs follow,
 * nested as the groups are, naming their members; then the edges in
 * document order, so that `link:<n>` and `linkStyle` count them as the
 * document does; then `linkStyle`, `style`, `class` and `click` lines, a
 * `class` line carrying a host's shape for its nodes.
 */
import type {
  ArrowHead,
  BuiltinShape,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from '../../model/types';
import {
  declarations,
  docFields,
  edgeFields,
  escapeText,
  groupFields,
  groupTree,
  hasControl,
  Ids,
  Lines,
  type Notes,
  nodeFields,
  OUTLINE_DOT,
  quoted,
  quotedRuns,
  runsText,
} from './common';
import { byClass } from './host-shapes';

/** Shapes written with brackets, opener and closer. */
const BRACKETS: Partial<Record<BuiltinShape, [string, string]>> = {
  rect: ['[', ']'],
  round: ['(', ')'],
  stadium: ['([', '])'],
  predefined: ['[[', ']]'],
  cylinder: ['[(', ')]'],
  circle: ['((', '))'],
  diamond: ['{', '}'],
  hexagon: ['{{', '}}'],
  receiveSignal: ['>', ']'],
  parallelogram: ['[/', '/]'],
  trapezoid: ['[/', '\\]'],
  manualOp: ['[\\', '/]'],
};

/** Shapes written with Mermaid 11's `@{ shape: ... }`. `note` is Mermaid's
 *  brace, which the import reads as a note. */
const NAMED: Partial<Record<BuiltinShape, string>> = {
  initial: 'f-circ',
  final: 'fr-circ',
  document: 'doc',
  multiDoc: 'docs',
  queue: 'das',
  delay: 'delay',
  display: 'curv-trap',
  manualInput: 'sl-rect',
  triangle: 'tri',
  merge: 'flip-tri',
  card: 'notch-rect',
  tape: 'flag',
  storedData: 'bow-rect',
  internalStorage: 'win-pane',
  summing: 'cross-circ',
  hourglass: 'hourglass',
  bar: 'fork',
  cloud: 'cloud',
  note: 'brace',
  text: 'text',
};

/** The `form` of an icon node for each shape Mermaid can draw it in. */
const FORMS: Partial<Record<string, string>> = {
  icon: '',
  rect: 'square',
  circle: 'circle',
  round: 'rounded',
};

const KEYWORDS = new Set(
  'end subgraph graph flowchart style class classdef click linkstyle direction acctitle accdescr default'.split(
    ' '
  )
);

/** Whether `id` is a flowchart id as written: no blank, none of the
 *  characters that end an id, no link inside it, not a keyword. */
export function isFlowId(id: string): boolean {
  if (!id || KEYWORDS.has(id.toLowerCase())) return false;
  if (/[\s[\](){}<>|&;:"'`,=@~#%\\/*+]/.test(id) || hasControl(id))
    return false;
  return !/-[-.>=]|\.-/.test(id);
}

const START: Partial<Record<ArrowHead, string>> = {
  none: '',
  solid: '<',
  dot: 'o',
  cross: 'x',
};
const END: Partial<Record<ArrowHead, string>> = {
  none: '',
  solid: '>',
  dot: 'o',
  cross: 'x',
};

/** Stroke width the import gives a thick link (`==>`). */
const THICK_WIDTH = 3;

/** Routing as `linkStyle ... interpolate`. */
const CURVES: Record<string, string> = {
  straight: 'linear',
  orthogonal: 'step',
  curved: 'basis',
};

export function writeFlowchart(
  doc: DiagramDoc,
  notes: Notes,
  classes: ReadonlyMap<string, string>
): string {
  const out = new Lines();
  const ids = new Ids(notes, isFlowId);
  const nodes = doc.nodes;
  const groups = doc.groups ?? [];
  docFields(doc, notes);
  out.line(doc.direction ? `flowchart ${doc.direction}` : 'flowchart');
  out.indent(1);

  // A group whose id Mermaid cannot hold, and that nothing names (no edge
  // ends at it, it has no style), is written as an untitled subgraph, as the
  // import's own untitled ones are; the rest keep their ids. Every id the
  // text names is reserved first, so a renamed one can never take a name
  // the document already uses.
  const named = new Set(doc.edges.flatMap(e => [e.from, e.to]));
  const anonymous = new Set(
    groups
      .filter(g => !isFlowId(g.id) && !named.has(g.id) && !g.style)
      .map(g => g.id)
  );
  for (const x of [...nodes, ...groups])
    if (!anonymous.has(x.id) && isFlowId(x.id)) ids.reserve(x.id);
  const name = (id: string): string => ids.get(id);

  for (const n of nodes) out.line(node(n, name(n.id), notes));

  // Subgraphs, members by name. Their order is the groups' order, parents
  // before children, which is how the import numbers untitled ones.
  const tree = groupTree(groups);
  const members = new Map<string, DiagramNode[]>();
  for (const n of nodes)
    if (n.group !== undefined) {
      const list = members.get(n.group) ?? [];
      list.push(n);
      members.set(n.group, list);
    }
  let index = 0;
  const writeGroup = (g: DiagramGroup): void => {
    groupFields(g, notes, ['group', 'label', 'labelRuns', 'style', 'y', 'h']);
    if (anonymous.has(g.id) && g.id !== `subgraph:${index}`)
      notes.renumbered('untitled subgraphs', g.id, `subgraph:${index}`);
    index++;
    const title =
      g.label === undefined
        ? undefined
        : g.labelRuns
          ? runsText(g.labelRuns, notes, g.id, 'title')
          : escapeText(g.label);
    if (anonymous.has(g.id))
      out.open(title !== undefined ? `subgraph "${title}"` : 'subgraph');
    else {
      const id = name(g.id);
      if (g.label === undefined)
        notes.add(
          'not-reimported',
          `Subgraph "${g.id}" has no title; Mermaid shows its id, so it is read back with the id as its title.`,
          g.id
        );
      out.open(
        g.label === undefined || (g.label === id && !g.labelRuns)
          ? `subgraph ${id}`
          : `subgraph ${id} [${g.labelRuns ? `"${title}"` : quoted(g.label)}]`
      );
    }
    for (const n of members.get(g.id) ?? []) out.line(name(n.id));
    for (const child of tree.get(g.id) ?? []) writeGroup(child);
    out.close('end');
  };
  for (const g of tree.get(undefined) ?? []) writeGroup(g);
  for (const n of nodes)
    if (n.group !== undefined && !groups.some(g => g.id === n.group))
      notes.add(
        'skipped',
        `"${n.id}" names a group that is not in the document; it is written outside any.`,
        n.id
      );

  // Edges, one statement each, in document order.
  const known = new Set([...nodes.map(n => n.id), ...groups.map(g => g.id)]);
  const styles: string[] = [];
  let k = 0;
  for (const e of doc.edges) {
    if (!known.has(e.from) || !known.has(e.to)) {
      notes.add(
        'skipped',
        `Edge "${e.id}" ends at an element that is not in the document; it was left out.`,
        e.id
      );
      continue;
    }
    if (anonymous.has(e.from) || anonymous.has(e.to))
      notes.add(
        'skipped',
        `Edge "${e.id}" ends at an untitled subgraph, which Mermaid cannot name; it was left out.`,
        e.id
      );
    else {
      const line = edge(e, k, notes, name);
      out.line(line.text);
      if (line.style) styles.push(`linkStyle ${k} ${line.style}`);
      k++;
    }
  }
  for (const s of styles) out.line(s);

  // Styles and links.
  for (const x of [...nodes, ...groups]) {
    const decl = declarations(x.style, false, notes, x.id);
    if (!decl.length) continue;
    if (anonymous.has(x.id))
      notes.add(
        'skipped',
        `The style of the untitled subgraph "${x.id}" cannot be written; Mermaid styles a subgraph by its id.`,
        x.id
      );
    else out.line(`style ${name(x.id)} ${decl.join(',')}`);
  }
  for (const [cls, members] of byClass(classes))
    out.line(`class ${members.map(name).join(',')} ${cls}`);
  for (const n of nodes)
    if (n.link !== undefined)
      out.line(`click ${name(n.id)} href "${escapeText(n.link)}"`);
  return out.text();
}

/** A node's declaration: its id, shape and label. */
function node(n: DiagramNode, id: string, notes: Notes): string {
  nodeFields(n, notes, [
    'group',
    'style',
    'link',
    'label',
    'labelRuns',
    'shape',
    'icon',
  ]);
  for (const k of [
    'compartments',
    'stereotype',
    'lifeline',
    'lifelineTo',
    'noteSide',
    'messageRange',
    'guard',
    'branches',
    'stem',
    'createAt',
    'destroyAt',
  ] as const)
    if (n[k] !== undefined) notes.dropped(`A flowchart node's "${k}"`, n.id);
  const label = n.label ?? '';
  const runs = n.labelRuns;
  const text = runs ? runsText(runs, notes, n.id) : escapeText(label);
  const shape = (n.shape ?? 'rect') as BuiltinShape;
  if (n.icon !== undefined) {
    const form = FORMS[shape];
    if (form !== undefined)
      return `${id}@{ icon: "${escapeText(n.icon)}", ${form ? `form: ${form}, ` : ''}label: "${text}" }`;
    notes.add(
      'dropped',
      `"${n.id}" has an icon on a ${shape}; Mermaid draws icons only on squares, circles and rounded boxes, so the icon was left out.`,
      n.id
    );
  } else if (shape === 'icon')
    notes.add(
      'approximate',
      `"${n.id}" is an icon node with no icon; it is written as a box.`,
      n.id
    );
  const brackets = BRACKETS[shape];
  if (brackets) {
    if (shape === 'rect' && label === id && !runs) return id;
    return `${id}${brackets[0]}${runs ? `"${text}"` : quoted(label)}${brackets[1]}`;
  }
  const named = NAMED[shape];
  if (named) return `${id}@{ shape: ${named}, label: "${text}" }`;
  if (shape !== 'icon')
    notes.approx(
      `Mermaid's flowchart has no "${shape}" shape; it is written as a box`,
      n.id
    );
  return label === id && !runs
    ? id
    : `${id}[${runs ? `"${text}"` : quoted(label)}]`;
}

/** An edge as one link statement, and its `linkStyle` declarations. */
function edge(
  e: DiagramEdge,
  index: number,
  notes: Notes,
  name: (id: string) => string
): { text: string; style?: string } {
  edgeFields(e, notes, [
    'labelRuns',
    ...(e.dash && !e.hidden ? ['dashStyle' as const] : []),
  ]);
  if (e.variant === 'message' || e.messageType !== undefined)
    notes.add(
      'approximate',
      `Message "${e.id}" is written as a flowchart link.`,
      e.id
    );
  for (const k of ['fromLabel', 'toLabel'] as const)
    if (e[k] !== undefined) notes.dropped('A label at an edge end', e.id);
  const head = (h: ArrowHead | undefined, map: typeof END, dflt: ArrowHead) => {
    const v = map[h ?? dflt];
    if (v !== undefined) return v;
    notes.approx(
      `Mermaid's flowchart has no "${h}" arrowhead; it is written as an arrow`,
      e.id
    );
    return map.solid as string;
  };
  const start = head(e.fromHead, START, 'none');
  const end = head(e.toHead, END, 'solid');
  const style = { ...e.style };
  let line: string;
  if (e.hidden) {
    line = '~~~';
    if (start || end || e.label !== undefined)
      notes.add(
        'not-reimported',
        `Edge "${e.id}" is hidden; Mermaid's invisible link has no arrowheads or label.`,
        e.id
      );
  } else if (e.dash) line = `${start}-.-${end}`;
  else if (style.strokeWidth === THICK_WIDTH) {
    line = `${start}==${end || '='}`;
    delete style.strokeWidth;
  } else line = `${start}--${end || '-'}`;
  const ownId = isFlowId(e.id) ? `${e.id}@` : '';
  if (!ownId && e.id !== `link:${index}`)
    notes.renumbered('edges without a Mermaid id', e.id, `link:${index}`);
  const label =
    e.label !== undefined && !e.hidden
      ? `|${quotedRuns(e.label, e.labelRuns, notes, e.id)}|`
      : '';
  const decl = declarations(style, true, notes, e.id);
  if (e.dash && !e.hidden && e.dashStyle === 'dotted')
    decl.push(`stroke-dasharray:${OUTLINE_DOT}`);
  const curve =
    e.routing !== undefined ? `interpolate ${CURVES[e.routing]} ` : '';
  return {
    text: `${name(e.from)} ${ownId}${line}${label} ${name(e.to)}`,
    ...(decl.length || curve
      ? { style: `${curve}${decl.join(',')}`.trim() }
      : {}),
  };
}
