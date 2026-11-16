/**
 * A parsed requirement diagram to a document.
 *
 * Each requirement (of every kind) and each element is a box: its name is
 * the label, its kind the `stereotype` (`Functional Requirement`,
 * `Element`), and its fields the rows of one compartment, written as
 * Mermaid draws them (`Id: 1`, `Text: ...`, `Risk: High`,
 * `Verification: Test`; for an element `Type: ...` and `Doc Ref: ...`),
 * the known fields first in that order and any other field after them as
 * written. A name that relations use but no block declares is an element.
 * Relations are dashed edges from source to destination with an open head,
 * labelled with the verb in guillemets (`«satisfies»`); `contains` is a
 * solid line with a circle at the container's end, the nearest head the
 * document has to Mermaid's circled plus. They are `link:<n>`, counted in
 * source order. The document is `free`: it is laid out in layers, and
 * `toMermaid` writes it back when asked for the `requirement` type.
 */
import type {
  Label,
  RequirementDiagram,
  RequirementField,
  RequirementKind,
  RequirementRelation,
  Span,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Direction,
} from '../model/types';
import type { Say } from './common';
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

/** The stereotype each kind is drawn with, as Mermaid draws it. */
const REQUIREMENT_STEREOTYPES: Record<RequirementKind, string> = {
  requirement: 'Requirement',
  functionalRequirement: 'Functional Requirement',
  interfaceRequirement: 'Interface Requirement',
  performanceRequirement: 'Performance Requirement',
  physicalRequirement: 'Physical Requirement',
  designConstraint: 'Design Constraint',
  element: 'Element',
};

/** The relation verbs Mermaid has. */
const REQUIREMENT_VERBS = [
  'contains',
  'copies',
  'derives',
  'satisfies',
  'verifies',
  'refines',
  'traces',
] as const;

/** A requirement's known fields, lower-cased, to the row's name and the
 *  values Mermaid allows (absent: any text). */
const REQUIREMENT_FIELDS: Record<string, [string, string[]?]> = {
  id: ['Id'],
  text: ['Text'],
  risk: ['Risk', ['Low', 'Medium', 'High']],
  verifymethod: [
    'Verification',
    ['Analysis', 'Inspection', 'Test', 'Demonstration'],
  ],
};
const ELEMENT_FIELDS: Record<string, [string, string[]?]> = {
  type: ['Type'],
  docref: ['Doc Ref'],
};

interface BoxAcc {
  span: Span;
  kind?: RequirementKind;
  fields: RequirementField[];
}

/** The rows of one box: the known fields in Mermaid's order, then the
 *  others as written, each said once. */
function rows(
  say: Say,
  kind: RequirementKind,
  fields: RequirementField[]
): string[] {
  const known = kind === 'element' ? ELEMENT_FIELDS : REQUIREMENT_FIELDS;
  const order = Object.keys(known);
  const first: string[][] = order.map(() => []);
  const rest: string[] = [];
  for (const f of fields) {
    const value = text(say, f.value);
    const k = f.key.toLowerCase();
    const at = order.indexOf(k);
    const def = known[k];
    if (at < 0 || !def) {
      say(
        'unknown-field',
        'warning',
        `"${f.key}" is not a field of ${kind === 'element' ? 'an element' : 'a requirement'}; it is kept as a row.`,
        f.keySpan
      );
      rest.push(`${f.key}: ${value}`);
      continue;
    }
    const [label, allowed] = def;
    let v = value;
    if (allowed) {
      const match = allowed.find(x => x.toLowerCase() === v.toLowerCase());
      if (match) v = match;
      else
        say(
          'invalid-value',
          'warning',
          `"${value}" is not one of ${allowed.join(', ')}; it is kept as written.`,
          f.value.span
        );
    }
    (first[at] as string[]).push(`${label}: ${v}`);
  }
  return [...first.flat(), ...rest].map(r => r.slice(0, LIMITS.textLength));
}

/** A field's value as plain text on one line. */
function text(say: Say, value: Label): string {
  return plain(say, value).replace(/\s*\n\s*/g, ' ');
}

export function requirementToDoc(
  d: RequirementDiagram,
  w: Warnings
): DiagramDoc {
  const say = sayer(w);
  const docId = idMaker(say);
  const sheet = styleSheet(say);
  const boxes = new Map<string, BoxAcc>();
  const relations: RequirementRelation[] = [];
  let direction: Direction | undefined;

  configNotes(say, d);

  const mention = (id: string, at: Span): BoxAcc => {
    let acc = boxes.get(id);
    if (!acc) {
      acc = { span: at, fields: [] };
      boxes.set(id, acc);
    }
    return acc;
  };

  for (const st of d.body)
    switch (st.kind) {
      case 'block': {
        const acc = mention(st.id, st.idSpan);
        if (acc.kind === undefined) acc.kind = st.type;
        else
          say(
            'duplicate-id',
            'warning',
            `"${st.id}" is declared twice; its fields were added to the first ${REQUIREMENT_STEREOTYPES[acc.kind].toLowerCase()}.`,
            st.idSpan
          );
        for (const cls of st.classes) sheet.assign(st.id, cls, st.idSpan);
        acc.fields.push(...st.fields);
        break;
      }
      case 'relation':
        mention(st.from, st.fromSpan);
        mention(st.to, st.toSpan);
        relations.push(st);
        break;
      case 'classes':
        mention(st.id, st.idSpan);
        for (const cls of st.classes) sheet.assign(st.id, cls, st.idSpan);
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
  for (const [id, acc] of boxes) {
    if (acc.kind === undefined)
      say(
        'unknown-target',
        'warning',
        `"${id}" is never declared; it is drawn as an element.`,
        acc.span
      );
    const kind = acc.kind ?? 'element';
    const node: DiagramNode = {
      id: docId(id, acc.span),
      label: id.slice(0, LIMITS.textLength),
      stereotype: REQUIREMENT_STEREOTYPES[kind],
    };
    const host = sheet.shape(id);
    if (host !== undefined) node.shape = host;
    const r = rows(say, kind, acc.fields);
    if (r.length) node.compartments = [r];
    nodes.push(withStyle(node, sheet.of(id, 'node')));
  }
  sheet.check(id => boxes.has(id));

  let containsSaid = false;
  const edges = relations.map((r, i): DiagramEdge => {
    const verb = r.verb.toLowerCase();
    const known = (REQUIREMENT_VERBS as readonly string[]).includes(verb);
    if (!known)
      say(
        'invalid-value',
        'warning',
        `"${r.verb}" is not a relation Mermaid has (${REQUIREMENT_VERBS.join(', ')}); it is kept as the label.`,
        r.verbSpan
      );
    const edge: DiagramEdge = {
      id: linkId(i),
      from: docId(r.from, r.fromSpan),
      to: docId(r.to, r.toSpan),
      label: `«${known ? verb : r.verb.slice(0, 64)}»`,
    };
    if (verb === 'contains') {
      edge.fromHead = 'circle';
      edge.toHead = 'none';
      if (!containsSaid) {
        containsSaid = true;
        say(
          'approximate-head',
          'info',
          '"contains" is drawn with a circle at the container, the nearest head to Mermaid\'s circled plus.',
          r.verbSpan
        );
      }
    } else {
      edge.toHead = 'open';
      edge.dash = true;
    }
    return edge;
  });

  return {
    version: 1,
    kind: 'free',
    ...(direction ? { direction } : {}),
    nodes,
    edges,
  };
}
