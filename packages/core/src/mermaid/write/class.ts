/**
 * A class document as a Mermaid class diagram.
 *
 * Classes are declared in document order, each with its annotation and
 * members in a body, inside `namespace` blocks for their groups; then the
 * relations in document order, each end with the head written next to it,
 * the cardinalities in quotes; then notes, styles and links. Generic types
 * the import wrote as `List<T>` are written back as Mermaid writes them,
 * `List~T~`.
 */
import type {
  ArrowHead,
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
  hasControl,
  Lines,
  type Notes,
  nodeFields,
} from './common';

const LEFT: Partial<Record<ArrowHead, string>> = {
  none: '',
  triangle: '<|',
  diamondFilled: '*',
  diamond: 'o',
  open: '<',
  lollipop: '()',
};
const RIGHT: Partial<Record<ArrowHead, string>> = {
  none: '',
  triangle: '|>',
  diamondFilled: '*',
  diamond: 'o',
  open: '>',
  lollipop: '()',
};

const KEYWORDS =
  /^(class|namespace|note|direction|style|classdef|cssclass|click|link|callback|acctitle|accdescr)$/i;

/**
 * A class name as the text writes it: bare when it can be, in backticks
 * otherwise. The import wraps a backtick name that holds a `:` in double
 * quotes, so such a name does not read back as it went in.
 */
export function className(id: string, notes: Notes): string {
  if (
    !KEYWORDS.test(id) &&
    !/[\s~{}[\]()<>:"`*|,;=&@]|--|\.\./.test(id) &&
    !hasControl(id) &&
    id.length > 0
  )
    return id;
  const inner = id;
  if (!/[`\n\r]/.test(inner) && inner) {
    if (inner.includes(':')) {
      notes.add(
        'not-reimported',
        `Class "${id}" holds a ":", so it is read back wrapped in double quotes.`,
        id
      );
      notes.names.set(id, `"${inner}"`);
    }
    return `\`${inner}\``;
  }
  const safe = inner.replace(/[^\p{L}\p{N}_]+/gu, '_') || 'Class';
  notes.renamed(
    id,
    safe,
    `"${id.slice(0, 60)}" cannot be a Mermaid class name; it is written as "${safe}".`
  );
  return safe;
}

/** A namespace name: Mermaid reads it to the first blank or brace, and has
 *  no quoted form, so anything else is replaced. */
function namespaceName(id: string, notes: Notes): string {
  if (/^[^\s{}`"]+$/.test(id)) return id;
  const safe = id.replace(/[\s{}`"]+/g, '_') || 'Namespace';
  notes.renamed(
    id,
    safe,
    `"${id.slice(0, 60)}" cannot be a namespace name; it is written as "${safe.slice(0, 60)}".`
  );
  return safe;
}

/** A member row with generic types as Mermaid writes them. */
function member(row: string): string {
  const opens = row.split('<').length - 1;
  const balanced =
    opens > 0 &&
    opens === row.split('>').length - 1 &&
    !row.includes('<<') &&
    /^[^<>]*(\w<|[^<]*>)/.test(row) &&
    [...row.matchAll(/</g)].every(m =>
      /[\w\])]/.test(row[(m.index ?? 0) - 1] ?? '')
    );
  return escapeText(balanced ? row.replace(/[<>]/g, '~') : row);
}

export function writeClass(
  doc: DiagramDoc,
  notes: Notes,
  classes: ReadonlyMap<string, string>
): string {
  docFields(doc, notes);
  const out = new Lines();
  out.line('classDiagram');
  out.indent(1);
  if (doc.direction) out.line(`direction ${doc.direction}`);
  const nodes = doc.nodes;
  const groups = doc.groups ?? [];
  const byId = new Map(nodes.map(n => [n.id, n]));
  const name = new Map<string, string>();
  for (const n of nodes)
    if (n.shape !== 'note') name.set(n.id, className(n.id, notes));
  const ref = (id: string): string => name.get(id) as string;

  // Edges: relations between classes, and the dashed lines tying a note to
  // its class.
  const noteFor = new Map<string, string>();
  const relations: DiagramEdge[] = [];
  for (const e of doc.edges) {
    const from = byId.get(e.from);
    const to = byId.get(e.to);
    if (from?.shape === 'note') {
      if (to && to.shape !== 'note' && !noteFor.has(from.id))
        noteFor.set(from.id, to.id);
      else
        notes.add(
          'skipped',
          `Edge "${e.id}" from a note is not one Mermaid can write; it was left out.`,
          e.id
        );
      continue;
    }
    if (!from || !to || to.shape === 'note') {
      notes.add(
        'skipped',
        `Edge "${e.id}" does not join two classes; it was left out.`,
        e.id
      );
      continue;
    }
    relations.push(e);
  }
  const lollipopEnd = new Set<string>();
  for (const e of relations) {
    if (byId.get(e.from)?.shape === 'lollipop') lollipopEnd.add(e.from);
    if (byId.get(e.to)?.shape === 'lollipop') lollipopEnd.add(e.to);
  }

  // Classes, inside their namespaces.
  const groupIds = new Map(groups.map(g => [g.id, g]));
  const path = (id: string | undefined): DiagramGroup[] => {
    const out: DiagramGroup[] = [];
    const seen = new Set<string>();
    for (
      let g = id !== undefined ? groupIds.get(id) : undefined;
      g && !seen.has(g.id);
    ) {
      seen.add(g.id);
      out.unshift(g);
      g = g.group !== undefined ? groupIds.get(g.group) : undefined;
    }
    return out;
  };
  const openPath: DiagramGroup[] = [];
  const written = new Set<string>();
  const enter = (target: DiagramGroup[]): void => {
    let k = 0;
    while (
      k < openPath.length &&
      k < target.length &&
      openPath[k] === target[k]
    )
      k++;
    while (openPath.length > k) {
      out.close('}');
      openPath.pop();
    }
    for (const g of target.slice(k)) {
      if (!written.has(g.id)) {
        written.add(g.id);
        groupFields(g, notes, ['group', 'label', 'y', 'h']);
        if (g.label !== undefined && g.label !== g.id)
          notes.add(
            'dropped',
            `Namespace "${g.id}" is titled "${g.label}"; a Mermaid namespace shows its name, so the title was left out.`,
            g.id
          );
        if (g.style !== undefined) notes.dropped('A namespace style', g.id);
      }
      out.open(`namespace ${namespaceName(g.id, notes)} {`);
      openPath.push(g);
    }
  };
  for (const n of nodes) {
    if (n.shape === 'note') continue;
    if (n.shape === 'lollipop' && lollipopEnd.has(n.id) && !n.compartments) {
      nodeFields(n, notes, ['label', 'shape', 'group']);
      if (n.label !== undefined && n.label !== n.id)
        notes.dropped('A label on a lollipop interface', n.id);
      continue;
    }
    enter(path(n.group));
    writeClassNode(n, ref(n.id), out, notes, classes.get(n.id));
  }
  enter([]);
  for (const g of groups)
    if (!written.has(g.id)) {
      enter(path(g.id));
      enter([]);
    }

  // Relations.
  relations.forEach((e, k) => {
    edgeFields(e, notes);
    if (e.style !== undefined || e.routing !== undefined || e.hidden)
      notes.dropped('A relation style, routing or hiding', e.id);
    if (e.id !== `link:${k}`) notes.renumbered('relations', e.id, `link:${k}`);
    const end = (
      h: ArrowHead | undefined,
      id: string,
      map: typeof LEFT,
      dflt: ArrowHead
    ): string => {
      if (byId.get(id)?.shape === 'lollipop' && (h ?? 'none') === 'none')
        return '()';
      const v = map[h ?? dflt];
      if (v !== undefined) return v;
      notes.approx(
        `Mermaid's class diagram has no "${h ?? dflt}" end; it is written as an open arrowhead`,
        e.id
      );
      return map.open as string;
    };
    const left = end(e.fromHead, e.from, LEFT, 'none');
    const right = end(e.toHead, e.to, RIGHT, 'solid');
    const card = (s: string | undefined): string =>
      s !== undefined ? ` "${escapeText(s)}"` : '';
    out.line(
      `${ref(e.from)}${card(e.fromLabel)} ${left}${e.dash ? '..' : '--'}${right}${card(e.toLabel)} ${ref(e.to)}${e.label ? ` : ${escapeText(e.label)}` : ''}`
    );
  });

  // Notes, in order; one tied to a class says which.
  let noteIndex = 0;
  for (const n of nodes) {
    if (n.shape !== 'note') continue;
    nodeFields(n, notes, ['label', 'shape', 'group']);
    if (n.style !== undefined) notes.dropped('A note style', n.id);
    if (n.id !== `note:${noteIndex}`)
      notes.renumbered('notes', n.id, `note:${noteIndex}`);
    noteIndex++;
    const target = noteFor.get(n.id);
    const text = `"${escapeText(n.label ?? '')}"`;
    out.line(
      target !== undefined ? `note for ${ref(target)} ${text}` : `note ${text}`
    );
  }
  for (const n of nodes) {
    if (n.shape === 'note' || !name.has(n.id)) continue;
    const decl = declarations(n.style, false, notes, n.id);
    // `style` and `click` name a class bare; one in backticks they cannot.
    const bare = !ref(n.id).startsWith('`');
    if ((decl.length || n.link !== undefined) && !bare)
      notes.add(
        'dropped',
        `"${n.id}" is written in backticks, which "style" and "click" cannot name; its style and link were left out.`,
        n.id
      );
    else {
      if (decl.length) out.line(`style ${ref(n.id)} ${decl.join(',')}`);
      if (n.link !== undefined)
        out.line(`click ${ref(n.id)} href "${escapeText(n.link)}"`);
    }
  }
  return out.text();
}

function writeClassNode(
  n: DiagramNode,
  id: string,
  out: Lines,
  notes: Notes,
  cls: string | undefined
): void {
  nodeFields(n, notes, [
    'label',
    'shape',
    'group',
    'compartments',
    'stereotype',
    'style',
    'link',
  ]);
  if (n.shape !== undefined && n.shape !== 'rect')
    notes.approx(`A class is a box; a ${n.shape} is written as one`, n.id);
  if (n.icon !== undefined) notes.dropped('An icon', n.id);
  const label = n.label ?? '';
  // `Repository<T>` titles the class `Repository` with the generic `T`.
  const generic =
    label.startsWith(`${n.id}<`) &&
    label.endsWith('>') &&
    !label.slice(n.id.length + 1, -1).includes('~')
      ? label.slice(n.id.length + 1, -1)
      : undefined;
  const head = `class ${id}${
    generic !== undefined
      ? `~${generic}~`
      : label === n.id
        ? ''
        : `["${escapeText(label)}"]`
  }${cls !== undefined ? `:::${cls}` : ''}`;
  const rows = n.compartments ?? [];
  const body: string[] = [];
  if (n.stereotype !== undefined) body.push(`<<${escapeText(n.stereotype)}>>`);
  const [fields = [], methods = [], ...rest] = rows;
  if (rest.length || (rows.length === 2 && (!fields.length || !methods.length)))
    notes.add(
      'not-reimported',
      `"${n.id}" has compartments Mermaid cannot keep apart; its rows are read back as fields and methods.`,
      n.id
    );
  const all = rows.flat();
  const asRead = [
    all.filter(r => !r.includes('(')),
    all.filter(r => r.includes('(')),
  ].filter(c => c.length);
  if (JSON.stringify(asRead) !== JSON.stringify(rows) && !rest.length)
    notes.add(
      'not-reimported',
      `The rows of "${n.id}" are read back as fields (no parentheses) then methods (with them).`,
      n.id
    );
  for (const r of all) body.push(member(r));
  if (!body.length) {
    out.line(head);
    return;
  }
  out.open(`${head} {`);
  for (const b of body) out.line(b);
  out.close('}');
}
