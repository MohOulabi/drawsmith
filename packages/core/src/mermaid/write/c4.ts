/**
 * A document as a Mermaid C4 diagram, the reverse of how the import reads
 * one.
 *
 * - The header is the one the document was read under, when its
 *   `notation` says so. Otherwise it is worked out from what the document
 *   holds. A frame with a description, or a frame whose type is not one
 *   of the three fixed boundary types in a document with no person or
 *   system, makes it `C4Deployment`; relations whose
 *   labels all start with a number make it `C4Dynamic`; then
 *   `C4Component`, `C4Container` or `C4Context` by the elements' types.
 *   Read back, every header gives the same document, so the header changes
 *   only how Mermaid itself draws the text.
 * - A node's `stereotype` names its macro (`external_system_db` is
 *   `SystemDb_Ext`); its label's lines are the name, the technology in
 *   brackets (containers and components) and the description.
 * - A frame's title lines are its label, its type in brackets and a
 *   description: `[ENTERPRISE]`, `[SYSTEM]` and `[CONTAINER]` are written
 *   as their own boundaries, others as `Deployment_Node` under the
 *   deployment header and as `Boundary` under the others.
 * - Edges are `Rel`, `BiRel` (a head at both ends) or `Rel_Back` (a head
 *   at the start), and a `Rel` with sides is `Rel_U`, `Rel_D`, `Rel_L` or
 *   `Rel_R` by the side it leaves.
 * - Hex colours are written with `UpdateElementStyle` and
 *   `UpdateRelStyle`; an external element's `slate` is its type's own.
 */
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  EdgeStyle,
  NodeStyle,
} from '../../model/types';
import {
  docFields,
  edgeFields,
  escapeText,
  groupFields,
  groupTree,
  hexOnly,
  Ids,
  Lines,
  type Notes,
  nodeFields,
} from './common';

/** The fixed boundary types and their macros. */
const FIXED: Record<string, string> = {
  ENTERPRISE: 'Enterprise_Boundary',
  SYSTEM: 'System_Boundary',
  CONTAINER: 'Container_Boundary',
};

/** The relation macro that leaves by each side. */
const BY_SIDE: Record<string, [string, string]> = {
  top: ['Rel_U', 'bottom'],
  bottom: ['Rel_D', 'top'],
  left: ['Rel_L', 'right'],
  right: ['Rel_R', 'left'],
};
const OPPOSITE: Record<string, string> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/** A stereotype the import gives: `external_`, a base, `_db` or `_queue`. */
const STEREOTYPE =
  /^(external_)?(person|system|container|component)(_db|_queue)?$/;

/** A title or label read back into its parts: the first line, the
 *  bracketed second line when there is one, and the rest. */
function parts(
  text: string | undefined,
  bracket: boolean
): [string, string, string] {
  const lines = (text ?? '').split('\n');
  const first = lines[0] as string;
  const m = bracket ? /^\[(.*)\]$/.exec(lines[1] ?? '') : null;
  const rest = lines.slice(m ? 2 : 1).join('\n');
  return [first, m ? (m[1] as string) : '', rest];
}

/** A quoted argument. */
function q(s: string): string {
  return `"${escapeText(s)}"`;
}

/** Arguments with the empty optional ones at the end left out. */
function args(required: string[], optional: string[]): string {
  const out = [...required, ...optional.map(s => q(s))];
  while (out.length > required.length && out[out.length - 1] === '""')
    out.pop();
  return out.join(', ');
}

/** The five headers. */
const HEADERS = [
  'C4Context',
  'C4Container',
  'C4Component',
  'C4Dynamic',
  'C4Deployment',
];

/** The header the document is written under. */
function header(doc: DiagramDoc): string {
  const { name, type, variant = '' } = doc.notation ?? {};
  const read =
    name === 'mermaid' && type === 'c4'
      ? HEADERS.find(h => h.toLowerCase() === variant.toLowerCase())
      : undefined;
  if (read) return read;
  const types = doc.nodes.map(n => n.stereotype ?? '');
  const framed = (doc.groups ?? []).map(g => parts(g.label, true));
  const deployment =
    framed.some(([, , descr]) => descr !== '') ||
    (framed.some(([, type]) => type !== '' && !(type in FIXED)) &&
      !types.some(t => /(^|_)(person|system)(_|$)/.test(t)));
  if (deployment) return 'C4Deployment';
  if (doc.edges.length && doc.edges.every(e => /^\d+:/.test(e.label ?? '')))
    return 'C4Dynamic';
  if (types.some(t => /(^|_)component(_|$)/.test(t))) return 'C4Component';
  if (types.some(t => /(^|_)container(_|$)/.test(t))) return 'C4Container';
  return 'C4Context';
}

/** Colour arguments for a style: hex colours only. */
function colours(
  style: (NodeStyle & EdgeStyle) | undefined,
  names: [keyof NodeStyle, string][],
  notes: Notes,
  id: string
): string[] {
  const out: string[] = [];
  for (const [key, name] of names) {
    const v = style?.[key] as string | undefined;
    if (v === undefined) continue;
    const hex = hexOnly(v);
    if (hex) out.push(`$${name}=${q(hex)}`);
    else notes.dropped('A palette colour (it follows the theme)', id);
  }
  return out;
}

export function writeC4(doc: DiagramDoc, notes: Notes): string {
  docFields(doc, notes);
  if (doc.direction !== undefined)
    notes.dropped('A direction (C4 diagrams have none)');
  const kind = header(doc);
  const out = new Lines();
  out.line(kind);
  out.indent(1);
  // Any run of letters, digits, `_`, `.` and `-` that starts with no
  // punctuation reads back as the same alias.
  const ids = new Ids(notes, id => /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u.test(id));
  const styles: string[] = [];
  const groups = doc.groups ?? [];
  const tree = groupTree(groups);
  const nodeIndex = new Map(doc.nodes.map((n, i) => [n.id, i]));
  const groupIds = new Set(groups.map(g => g.id));

  /** The first node index in each group, its own and its frames'. */
  const firstIn = new Map<string, number>();
  const first = (g: DiagramGroup): number => {
    const known = firstIn.get(g.id);
    if (known !== undefined) return known;
    firstIn.set(g.id, Number.POSITIVE_INFINITY);
    let min = Number.POSITIVE_INFINITY;
    for (const n of doc.nodes)
      if (n.group === g.id) min = Math.min(min, nodeIndex.get(n.id) as number);
    for (const c of tree.get(g.id) ?? []) min = Math.min(min, first(c));
    firstIn.set(g.id, min);
    return min;
  };

  const writeNode = (n: DiagramNode): void => {
    nodeFields(n, notes, [
      'label',
      'shape',
      'style',
      'icon',
      'stereotype',
      'link',
    ]);
    if (n.compartments !== undefined)
      notes.dropped('Compartments on a C4 element', n.id);
    let m = STEREOTYPE.exec(n.stereotype ?? '');
    if (!m) {
      notes.approx('A node with no C4 type is written as a "System"', n.id);
      m = STEREOTYPE.exec('system') as RegExpExecArray;
    }
    const ext = m[1] !== undefined;
    const base = m[2] as string;
    let variant = m[3] ?? '';
    if (base === 'person' && variant) {
      notes.approx('A person is never a database or a queue', n.id);
      variant = '';
    }
    const shape =
      variant === '_db' ? 'cylinder' : variant === '_queue' ? 'queue' : 'rect';
    if ((n.shape ?? 'rect') !== shape)
      notes.approx(
        `A ${n.shape ?? 'rect'} is written as the shape its C4 type draws`,
        n.id
      );
    if (base === 'person' ? n.icon !== 'user' : n.icon !== undefined)
      notes.add(
        'not-reimported',
        `"${n.id}" is read back with ${base === 'person' ? 'the user icon' : 'no icon'}: a C4 element's icon comes from its type.`,
        n.id
      );
    const macro = `${base[0]?.toUpperCase()}${base.slice(1)}${variant === '_db' ? 'Db' : variant === '_queue' ? 'Queue' : ''}${ext ? '_Ext' : ''}`;
    const techn = base === 'container' || base === 'component';
    const [name, tech, descr] = parts(n.label, techn);
    const list = args(
      [ids.get(n.id), q(name)],
      techn ? [tech, descr] : [descr]
    );
    const link = n.link !== undefined ? `, $link=${q(n.link)}` : '';
    out.line(`${macro}(${list}${link})`);
    const style: NodeStyle = { ...n.style };
    if (ext && style.color === 'slate') delete style.color;
    elementStyle(n.id, style);
  };

  const elementStyle = (id: string, style: NodeStyle): void => {
    for (const k of Object.keys(style))
      if (k !== 'fill' && k !== 'textColor' && k !== 'color')
        notes.dropped(`The style property "${k}"`, id);
    const list = colours(
      style,
      [
        ['fill', 'bgColor'],
        ['textColor', 'fontColor'],
        ['color', 'borderColor'],
      ],
      notes,
      id
    );
    if (list.length)
      styles.push(`UpdateElementStyle(${ids.get(id)}, ${list.join(', ')})`);
  };

  const writeGroup = (g: DiagramGroup): void => {
    groupFields(g, notes, ['label', 'group', 'style']);
    const [name, type, descr] = parts(g.label, true);
    const alias = ids.get(g.id);
    const fixed = descr === '' ? FIXED[type] : undefined;
    const call = fixed
      ? `${fixed}(${alias}, ${q(name)})`
      : kind === 'C4Deployment' || descr !== ''
        ? `Deployment_Node(${args([alias, q(name)], [type, descr])})`
        : `Boundary(${args([alias, q(name)], [type])})`;
    out.open(`${call} {`);
    scope(g.id);
    out.close('}');
    if (g.style) elementStyle(g.id, { ...g.style });
  };

  /** The nodes and frames of one group (or of the top), in the order that
   *  reads back as the document's own. */
  const scope = (group: string | undefined): void => {
    const items: [number, number, () => void][] = [];
    for (const n of doc.nodes) {
      const at =
        n.group !== undefined && groupIds.has(n.group) ? n.group : undefined;
      if (at === group)
        items.push([nodeIndex.get(n.id) as number, 0, () => writeNode(n)]);
    }
    const frames = tree.get(group) ?? [];
    for (const [i, g] of frames.entries())
      items.push([first(g), i + 1, () => writeGroup(g)]);
    items.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [, , write] of items) write();
  };
  scope(undefined);

  const pairs = new Set<string>();
  const writeEdge = (e: DiagramEdge, index: number): void => {
    edgeFields(e, notes, ['fromPort', 'toPort']);
    if (e.id !== `link:${index}`)
      notes.renumbered('relations', e.id, `link:${index}`);
    if (e.variant === 'message')
      notes.approx('A message is written as a relation', e.id);
    if (e.dash || e.routing !== undefined || e.hidden)
      notes.dropped('A dash, routing or hiding on a relation', e.id);
    for (const x of ['fromLabel', 'toLabel'] as const)
      if (e[x] !== undefined) notes.dropped('A label at a relation end', e.id);
    const from = e.fromHead ?? 'none';
    const to = e.toHead ?? 'solid';
    let macro =
      from === 'none' && to === 'solid'
        ? 'Rel'
        : from === 'solid' && to === 'solid'
          ? 'BiRel'
          : from === 'solid' && to === 'none'
            ? 'Rel_Back'
            : '';
    if (!macro) {
      notes.approx(
        'An arrowhead C4 has not is written as a plain relation',
        e.id
      );
      macro = 'Rel';
    }
    const side = e.fromPort ?? (e.toPort ? OPPOSITE[e.toPort] : undefined);
    if (side !== undefined) {
      const by = BY_SIDE[side];
      if (!by || macro !== 'Rel')
        notes.dropped(
          'A side that is not a straight way up, down, left or right on a plain relation',
          e.id
        );
      else {
        macro = by[0];
        if ((e.toPort ?? by[1]) !== by[1])
          notes.approx(
            'A relation arrives on the side facing the one it leaves',
            e.id
          );
      }
    }
    let [label, techn, descr] = parts(e.label, true);
    let number = '';
    if (kind === 'C4Dynamic') {
      const m = /^(\d+): ?([\s\S]*)$/.exec(label);
      if (m) {
        label = m[2] as string;
        if (Number(m[1]) !== index + 1) number = m[1] as string;
      }
      if (number && macro !== 'Rel') {
        notes.add(
          'not-reimported',
          `"${e.id}" is numbered ${index + 1} when read back: only a plain relation can carry its own number.`,
          e.id
        );
        number = '';
      }
    }
    const list = args(
      [ids.get(e.from), ids.get(e.to), q(label)],
      [techn, descr]
    );
    out.line(number ? `RelIndex(${number}, ${list})` : `${macro}(${list})`);
    const style: EdgeStyle = { ...e.style };
    for (const key of Object.keys(style))
      if (key !== 'color' && key !== 'textColor')
        notes.dropped(`The style property "${key}"`, e.id);
    const list2 = colours(
      style,
      [
        ['textColor', 'textColor'],
        ['color', 'lineColor'],
      ],
      notes,
      e.id
    );
    if (list2.length) {
      const pair = `${e.from}\u0000${e.to}`;
      if (pairs.has(pair))
        notes.add(
          'not-reimported',
          `"UpdateRelStyle" styles every relation from "${e.from}" to "${e.to}"; "${e.id}" shares its style with the others.`,
          e.id
        );
      pairs.add(pair);
      styles.push(
        `UpdateRelStyle(${ids.get(e.from)}, ${ids.get(e.to)}, ${list2.join(', ')})`
      );
    }
  };

  const known = new Set([...doc.nodes.map(n => n.id), ...groupIds]);
  let k = 0;
  for (const e of doc.edges) {
    if (!known.has(e.from) || !known.has(e.to)) {
      notes.add(
        'skipped',
        `Edge "${e.id}" does not join two elements; it was left out.`,
        e.id
      );
      continue;
    }
    writeEdge(e, k);
    k++;
  }

  for (const s of styles) out.line(s);
  return out.text();
}
