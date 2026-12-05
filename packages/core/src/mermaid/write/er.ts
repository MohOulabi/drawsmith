/**
 * An ER document as a Mermaid ER diagram.
 *
 * Entities are declared in document order with their attribute blocks;
 * relationships follow in document order with the crow's foot written next
 * to each entity at its end. An entity's rows are read as cells (key, name,
 * type, comment) and written as Mermaid's `type name KEYS "comment"`.
 */
import type { ArrowHead, DiagramDoc, DiagramNode } from '../../model/types';
import {
  declarations,
  docFields,
  edgeFields,
  escapeText,
  hasControl,
  Lines,
  type Notes,
  nodeFields,
} from './common';
import { KEY_CELL, readRows } from './rows';

const LEFT: Partial<Record<ArrowHead, string>> = {
  one: '||',
  zeroOrOne: '|o',
  oneOrMany: '}|',
  zeroOrMany: '}o',
};
const RIGHT: Partial<Record<ArrowHead, string>> = {
  one: '||',
  zeroOrOne: 'o|',
  oneOrMany: '|{',
  zeroOrMany: 'o{',
};

/** An entity name as the text writes it: bare, or in double quotes. */
export function entityName(id: string, notes: Notes): string {
  if (
    id &&
    !/[\s{}[\]|:"(),;]/.test(id) &&
    !hasControl(id) &&
    !/^(direction|classdef|class|style|acctitle|accdescr)$/i.test(id) &&
    !/^\d+\+?$/.test(id)
  )
    return id;
  const inner = id.replace(/["\n\r]/g, "'");
  if (inner !== id || inner.includes(':') || !inner) {
    notes.add(
      'not-reimported',
      `Entity "${id.slice(0, 60)}" is read back as ${inner.includes(':') ? 'wrapped in double quotes' : `"${inner}"`}.`,
      id
    );
    notes.names.set(id, inner.includes(':') ? `"${inner}"` : inner || 'entity');
  }
  return `"${inner || 'entity'}"`;
}

interface Attribute {
  keys: string;
  name: string;
  type: string;
  comment: string;
  /** What the key column holds when it is not keys, which is left out. */
  notKeys?: string;
}

/** The type written for a row that names none: Mermaid needs one. */
const NO_TYPE = 'unknown';

/**
 * Reads rows back into attributes, through the one reading of rows. Rows in
 * tab form are key, name, type and comment by place. Rows in the older
 * padded form have their first column read as keys when at least half its
 * filled cells are, so one cell that is not a key does not turn the table
 * one column over. A row may lack its name or its type.
 */
function attributes(rows: readonly string[]): Attribute[] {
  const tabbed = rows.some(r => r.includes('\t'));
  const cells = readRows(rows, tabbed ? 'er' : undefined).cells;
  const firsts = cells.map(r => r[0] as string).filter(Boolean);
  const keyed =
    tabbed ||
    (firsts.length > 0 &&
      firsts.filter(c => KEY_CELL.test(c)).length * 2 >= firsts.length);
  const out: Attribute[] = [];
  for (const r of cells) {
    const [keys = '', name, type, ...comment] = keyed ? r : ['', ...r];
    const valid = !keys || KEY_CELL.test(keys);
    out.push({
      ...(valid ? {} : { notKeys: keys }),
      keys: valid ? keys.replace(/\s*,\s*/g, ', ') : '',
      name: name ?? '',
      type: type ?? '',
      comment: comment.filter(Boolean).join(' '),
    });
  }
  return out;
}

export function writeEr(
  doc: DiagramDoc,
  notes: Notes,
  classes: ReadonlyMap<string, string>
): string {
  docFields(doc, notes);
  const out = new Lines();
  out.line('erDiagram');
  out.indent(1);
  if (doc.direction) out.line(`direction ${doc.direction}`);
  if (doc.groups?.length)
    notes.dropped('A group (ER diagrams have none)', doc.groups[0]?.id);
  const name = new Map(doc.nodes.map(n => [n.id, entityName(n.id, notes)]));

  for (const n of doc.nodes)
    writeEntity(n, name.get(n.id) as string, out, notes, classes.get(n.id));

  let k = 0;
  for (const e of doc.edges) {
    if (!name.has(e.from) || !name.has(e.to)) {
      notes.add(
        'skipped',
        `Edge "${e.id}" does not join two entities; it was left out.`,
        e.id
      );
      continue;
    }
    edgeFields(e, notes);
    if (e.style !== undefined || e.routing !== undefined || e.hidden)
      notes.dropped('A relationship style, routing or hiding', e.id);
    for (const x of ['fromLabel', 'toLabel'] as const)
      if (e[x] !== undefined)
        notes.dropped('A label at a relationship end', e.id);
    if (e.id !== `link:${k}`)
      notes.renumbered('relationships', e.id, `link:${k}`);
    k++;
    const end = (h: ArrowHead | undefined, map: typeof LEFT): string => {
      const v = h !== undefined ? map[h] : undefined;
      if (v !== undefined) return v;
      notes.approx(
        `A relationship end with no crow's foot is written as "exactly one"`,
        e.id
      );
      return map.one as string;
    };
    const label = e.label ?? '';
    out.line(
      `${name.get(e.from)} ${end(e.fromHead, LEFT)}${e.dash ? '..' : '--'}${end(e.toHead, RIGHT)} ${name.get(e.to)} : ${
        /^[\w-]+$/.test(label) ? label : `"${escapeText(label)}"`
      }`
    );
  }
  for (const n of doc.nodes) {
    const decl = declarations(n.style, false, notes, n.id);
    if (!decl.length) continue;
    // `style` names an entity bare; a quoted one it cannot.
    if ((name.get(n.id) as string).startsWith('"'))
      notes.add(
        'dropped',
        `"${n.id}" is written in quotes, which "style" cannot name; its style was left out.`,
        n.id
      );
    else out.line(`style ${name.get(n.id)} ${decl.join(',')}`);
  }
  return out.text();
}

function writeEntity(
  n: DiagramNode,
  ref: string,
  out: Lines,
  notes: Notes,
  cls: string | undefined
): void {
  nodeFields(n, notes, ['label', 'shape', 'compartments', 'style']);
  if (n.shape !== undefined && n.shape !== 'rect')
    notes.approx(`An entity is a box; a ${n.shape} is written as one`, n.id);
  if (n.stereotype !== undefined)
    notes.dropped('A stereotype on an entity', n.id);
  if (n.icon !== undefined) notes.dropped('An icon', n.id);
  if (n.link !== undefined) notes.dropped('A link on an entity', n.id);
  const label = n.label ?? '';
  if (!label)
    notes.add(
      'not-reimported',
      `Entity "${n.id}" has no title; Mermaid shows its name, so it is read back with the name as its title.`,
      n.id
    );
  const head = `${ref}${label && label !== n.id ? `["${escapeText(label)}"]` : ''}${cls !== undefined ? `:::${cls}` : ''}`;
  const rows = n.compartments ?? [];
  if (rows.length > 1)
    notes.add(
      'not-reimported',
      `An entity has one compartment; the rows of "${n.id}" are read back as one.`,
      n.id
    );
  const all = rows.flat();
  if (!all.length) {
    out.line(head);
    return;
  }
  const attrs = attributes(all).filter((a, i) => {
    if (!a.name)
      notes.add(
        'skipped',
        `A Mermaid attribute needs a name; row ${i + 1} of "${n.id}" has none and was left out.`,
        n.id
      );
    return a.name;
  });
  if (!attrs.length) {
    out.line(head);
    return;
  }
  out.open(`${head} {`);
  for (const a of attrs) {
    if (a.notKeys !== undefined)
      notes.add(
        'dropped',
        `Mermaid keys are PK, FK and UK; "${a.notKeys}" in the key column of "${a.name}" in "${n.id}" is none of them and was left out.`,
        n.id
      );
    if (!a.type)
      notes.add(
        'not-reimported',
        `A Mermaid attribute needs a type; "${a.name}" in "${n.id}" has none and is written as "${NO_TYPE}", which is read back as its type.`,
        n.id
      );
    const word = (s: string): string => {
      const w = s.replace(/\s+/g, '_').replace(/["{}|,]/g, '_');
      if (w !== s)
        notes.add(
          'not-reimported',
          `"${s}" in an attribute of "${n.id}" is written as "${w}": Mermaid attribute names and types are single words.`,
          n.id
        );
      return w;
    };
    const type = !a.type
      ? NO_TYPE
      : /^[^\s{}"|()]+(\([^()]*\))?(\[\])?$/.test(a.type)
        ? a.type
        : word(a.type);
    const comment = a.comment.replace(/"/g, "'");
    if (comment !== a.comment)
      notes.add(
        'not-reimported',
        `A double quote in a comment of "${n.id}" is written as a single one.`,
        n.id
      );
    out.line(
      [type, word(a.name), a.keys, comment ? `"${comment}"` : '']
        .filter(Boolean)
        .join(' ')
    );
  }
  out.close('}');
}
