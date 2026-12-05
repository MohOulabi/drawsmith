/**
 * A parsed ER diagram to a document.
 *
 * An entity is a node titled with its alias (or its name) and, when it has
 * attributes, one compartment of rows. A row is written in tab form, its
 * cells key, name, type and comment by place, parted by tabs (`writeRows`).
 * Relationships are flow edges, `from` the entity written on the left, with
 * the crow's foot written next to each entity at its end, dashed when
 * non-identifying, and labelled with the relationship's text. They are
 * `link:<n>`, counted in source order.
 */
import type {
  ErAttribute,
  ErDiagram,
  ErRelationship,
  Label,
  Span,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import { writeRows } from '../model/rows';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Direction,
} from '../model/types';
import {
  accNote,
  configNotes,
  idMaker,
  plain,
  sayer,
  styleSheet,
  withStyle,
} from './common';
import { linkId } from './ids';
import type { Warnings } from './warnings';

interface EntityAcc {
  span: Span;
  alias?: Label;
  attributes: ErAttribute[];
}

/** Rows in tab form: key, name, type and comment, by place. */
function rows(attributes: ErAttribute[]): string[] {
  return writeRows(
    attributes.map(a => [a.keys.join(', '), a.name, a.type, a.comment ?? '']),
    'table'
  ).map(r => r.slice(0, LIMITS.textLength));
}

export function erToDoc(d: ErDiagram, w: Warnings): DiagramDoc {
  const say = sayer(w);
  const docId = idMaker(say);
  const sheet = styleSheet(say);
  const entities = new Map<string, EntityAcc>();
  const edges: DiagramEdge[] = [];
  let direction: Direction | undefined;

  configNotes(say, d);

  const mention = (id: string, at: Span, classes: string[]): EntityAcc => {
    let acc = entities.get(id);
    if (!acc) {
      acc = { span: at, attributes: [] };
      entities.set(id, acc);
    }
    for (const cls of classes) sheet.assign(id, cls, at);
    return acc;
  };

  const relations: ErRelationship[] = [];
  for (const st of d.body)
    switch (st.kind) {
      case 'entity': {
        const acc = mention(st.id, st.idSpan, st.classes);
        if (st.alias) acc.alias = st.alias;
        acc.attributes.push(...st.attributes);
        break;
      }
      case 'relationship':
        mention(st.from, st.fromSpan, st.fromClasses);
        mention(st.to, st.toSpan, st.toClasses);
        relations.push(st);
        break;
      case 'direction':
        direction = st.value === 'TD' ? 'TB' : st.value;
        break;
      case 'classDef':
        sheet.def(st);
        break;
      case 'class':
        for (const id of st.ids)
          for (const cls of st.classes) sheet.assign(id, cls, st.span);
        break;
      case 'style':
        sheet.style(st);
        break;
      case 'accTitle':
      case 'accDescr':
        accNote(say, st.kind, st.span);
        break;
      case 'comment':
        break;
    }

  const nodes: DiagramNode[] = [];
  for (const [id, acc] of entities) {
    const node: DiagramNode = {
      id: docId(id, acc.span),
      label: acc.alias ? plain(say, acc.alias) : id.slice(0, LIMITS.textLength),
    };
    const host = sheet.shape(id);
    if (host !== undefined) node.shape = host;
    if (acc.attributes.length) node.compartments = [rows(acc.attributes)];
    nodes.push(withStyle(node, sheet.of(id, 'node')));
  }
  sheet.check(id => entities.has(id));

  relations.forEach((r, i) => {
    const edge: DiagramEdge = {
      id: linkId(i),
      from: docId(r.from, r.fromSpan),
      to: docId(r.to, r.toSpan),
      fromHead: r.fromCard,
      toHead: r.toCard,
    };
    if (r.label) edge.label = plain(say, r.label);
    if (!r.identifying) edge.dash = true;
    edges.push(edge);
  });

  return {
    version: 1,
    kind: 'er',
    ...(direction ? { direction } : {}),
    nodes,
    edges,
  };
}
