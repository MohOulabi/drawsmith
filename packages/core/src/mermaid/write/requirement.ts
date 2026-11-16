/**
 * A document as a Mermaid requirement diagram.
 *
 * Each node is a block, in document order: its kind from its stereotype
 * (`Functional Requirement` is `functionalRequirement`), its fields from
 * the rows the import writes (`Id: 1`, `Text: ...`, `Risk: High`,
 * `Verification: Test`, `Type: ...`, `Doc Ref: ...`), and any other row
 * written `name: value` as a field of that name. Edges follow in document
 * order as `source - verb -> destination`, the verb read from the label
 * (`«satisfies»` or `satisfies`); an edge with no verb Mermaid has is
 * written as `traces`, with a warning.
 */
import type { DiagramDoc, DiagramNode } from '../../model/types';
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

/** Stereotypes, lower-cased without spaces, to the block keyword. */
const KINDS: Record<string, string> = {
  requirement: 'requirement',
  functionalrequirement: 'functionalRequirement',
  interfacerequirement: 'interfaceRequirement',
  performancerequirement: 'performanceRequirement',
  physicalrequirement: 'physicalRequirement',
  designconstraint: 'designConstraint',
  element: 'element',
};

const VERBS = [
  'contains',
  'copies',
  'derives',
  'satisfies',
  'verifies',
  'refines',
  'traces',
];

/** Row names, lower-cased, to the field each writes, for each side. */
const REQUIREMENT_ROWS: Record<string, string> = {
  id: 'id',
  text: 'text',
  risk: 'risk',
  verification: 'verifymethod',
};
const ELEMENT_ROWS: Record<string, string> = {
  type: 'type',
  'doc ref': 'docref',
};

/** Fields whose values are one word Mermaid knows, written lower-case. */
const CHOICES: Record<string, string[]> = {
  risk: ['low', 'medium', 'high'],
  verifymethod: ['analysis', 'inspection', 'test', 'demonstration'],
};

/** Words a bare name may not be. */
const KEYWORDS =
  /^(requirement|functionalrequirement|interfacerequirement|performancerequirement|physicalrequirement|designconstraint|element|direction|classdef|class|style|acctitle|accdescr)$/i;

/** A name as the text writes it: bare, quoted, or null when it cannot be
 *  written so that it reads back as the same id. */
function nameFor(id: string): string | null {
  if (/^[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*$/u.test(id) && !KEYWORDS.test(id))
    return id;
  // An id the import wrapped in quotes, because its name holds a `:`.
  if (/^"[^"]*:[^"]*"$/.test(id) && !hasControl(id) && id.trim() === id)
    return id;
  if (id && !/[":]/.test(id) && !hasControl(id) && id.trim() === id)
    return `"${id}"`;
  return null;
}

/** The name an id is read back as, quotes taken off. */
function bare(name: string): string {
  return name.startsWith('"') ? name.slice(1, -1) : name;
}

/** A field value: bare when it is plain, quoted otherwise. Quoted text is
 *  Markdown to Mermaid, so `*` and `_` that would read as emphasis are
 *  written as character codes. */
function value(s: string, quote: boolean): string {
  if (!quote && /^[\p{L}\p{N}_][\p{L}\p{N}_./-]*$/u.test(s)) return s;
  const edge = /(^|[\s([{"'*])_|_($|[\s)\]}.,;:!?"'*])/.test(s);
  return `"${escapeText(s, edge ? '*_' : '*')}"`;
}

export function writeRequirement(
  doc: DiagramDoc,
  notes: Notes,
  classes: ReadonlyMap<string, string>
): string {
  docFields(doc, notes);
  const out = new Lines();
  out.line('requirementDiagram');
  out.indent(1);
  if (doc.direction) out.line(`direction ${doc.direction}`);
  if (doc.groups?.length)
    notes.dropped(
      'A group (requirement diagrams have none)',
      doc.groups[0]?.id
    );

  const name = new Map<string, string>();
  const used = new Set<string>();
  for (const n of doc.nodes) {
    let ref = nameFor(n.id);
    if (ref === null || used.has(bare(ref))) {
      const base =
        n.id
          .replace(/[^\p{L}\p{N}_]+/gu, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 60) || 'node';
      ref = base;
      for (let k = 1; used.has(ref) || KEYWORDS.test(ref); k++)
        ref = `${base}_${k}`;
      notes.add(
        'renamed-id',
        `"${n.id.slice(0, 60)}" is not a name Mermaid can hold here; it is written as "${ref}".`,
        n.id
      );
    }
    used.add(bare(ref));
    name.set(n.id, ref);
  }

  for (const n of doc.nodes)
    writeBlock(n, name.get(n.id) as string, out, notes, classes.get(n.id));

  let k = 0;
  for (const e of doc.edges) {
    const from = name.get(e.from);
    const to = name.get(e.to);
    if (from === undefined || to === undefined) {
      notes.add(
        'skipped',
        `Edge "${e.id}" does not join two boxes; it was left out.`,
        e.id
      );
      continue;
    }
    edgeFields(e, notes);
    if (e.style !== undefined || e.routing !== undefined || e.hidden)
      notes.dropped('A relation style, routing or hiding', e.id);
    for (const x of ['fromLabel', 'toLabel'] as const)
      if (e[x] !== undefined) notes.dropped('A label at a relation end', e.id);
    if (e.id !== `link:${k}`) notes.renumbered('relations', e.id, `link:${k}`);
    k++;
    const said = (e.label ?? '')
      .trim()
      .replace(/^«(.*)»$/, '$1')
      .trim();
    let verb = said.toLowerCase();
    if (!VERBS.includes(verb)) {
      notes.add(
        'approximate',
        `Edge "${e.id}" names no relation Mermaid has${said ? ` ("${said.slice(0, 40)}")` : ''}; it is written as "traces".`,
        e.id
      );
      verb = 'traces';
    }
    const contains = verb === 'contains';
    if (
      (e.fromHead ?? 'none') !== (contains ? 'circle' : 'none') ||
      (e.toHead ?? 'solid') !== (contains ? 'none' : 'open') ||
      (e.dash ?? false) !== !contains
    )
      notes.approx(
        "A relation's heads and dash follow its verb in Mermaid; they are written as the verb draws them",
        e.id
      );
    if (e.label !== undefined && e.label !== `«${verb}»`)
      notes.add(
        'not-reimported',
        `The label of "${e.id}" is read back as "«${verb}»".`,
        e.id
      );
    out.line(`${from} - ${verb} -> ${to}`);
  }

  for (const n of doc.nodes) {
    const decl = declarations(n.style, false, notes, n.id);
    if (!decl.length) continue;
    const ref = name.get(n.id) as string;
    if (ref.startsWith('"'))
      notes.add(
        'dropped',
        `"${n.id}" is written in quotes, which "style" cannot name; its style was left out.`,
        n.id
      );
    else out.line(`style ${ref} ${decl.join(',')}`);
  }
  return out.text();
}

function writeBlock(
  n: DiagramNode,
  ref: string,
  out: Lines,
  notes: Notes,
  cls: string | undefined
): void {
  nodeFields(n, notes, [
    'label',
    'shape',
    'compartments',
    'style',
    'stereotype',
  ]);
  if (n.shape !== undefined && n.shape !== 'rect')
    notes.approx(
      `A requirement is a box; a ${n.shape} is written as one`,
      n.id
    );
  if (n.icon !== undefined) notes.dropped('An icon', n.id);
  if (n.link !== undefined) notes.dropped('A link on a requirement', n.id);
  if (n.label !== bare(ref))
    notes.add(
      'not-reimported',
      `Mermaid shows a requirement's name; "${n.id}" is read back with "${bare(ref)}" as its label.`,
      n.id
    );

  const rows = n.compartments ?? [];
  if (rows.length > 1)
    notes.add(
      'not-reimported',
      `A requirement has one compartment; the rows of "${n.id}" are read back as one.`,
      n.id
    );
  const all = rows.flat();
  const kindKey = (n.stereotype ?? '')
    .replace(/^«|»$/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
  let kind = KINDS[kindKey];
  if (kind === undefined) {
    const asRequirement = all.some(
      r => (r.split(':')[0] ?? '').trim().toLowerCase() in REQUIREMENT_ROWS
    );
    kind = asRequirement ? 'requirement' : 'element';
    notes.add(
      'approximate',
      `"${n.id}" has ${n.stereotype ? `the stereotype "${n.stereotype.slice(0, 40)}", which is no kind Mermaid has` : 'no kind'}; it is written as ${kind === 'element' ? 'an element' : 'a requirement'}.`,
      n.id
    );
  }
  const known = kind === 'element' ? ELEMENT_ROWS : REQUIREMENT_ROWS;

  out.open(`${kind} ${ref}${cls !== undefined ? `:::${cls}` : ''} {`);
  for (const r of all) {
    const colon = r.indexOf(':');
    const key = colon < 0 ? '' : r.slice(0, colon).trim();
    const v = colon < 0 ? '' : r.slice(colon + 1).trim();
    const field = known[key.toLowerCase()] ?? (/^\w+$/.test(key) ? key : '');
    if (!field || !v) {
      notes.add(
        'skipped',
        `A row of "${n.id}" is not "name: value" with a value; it was left out.`,
        n.id
      );
      continue;
    }
    const choice = CHOICES[field]?.includes(v.toLowerCase());
    out.line(
      `${field}: ${choice ? v.toLowerCase() : value(v, field === 'text')}`
    );
  }
  out.close('}');
}
