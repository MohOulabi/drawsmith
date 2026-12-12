/**
 * A document to Mermaid text.
 */

import { isTimelineDoc } from '../../model/timeline';
import type { DiagramDoc } from '../../model/types';
import type { DrawingOptions } from '../../svg/drawing-options';
import { fitsArchitecture, writeArchitecture } from './architecture';
import { writeC4 } from './c4';
import { writeClass } from './class';
import type { MermaidWriteWarning } from './common';
import { Notes } from './common';
import { writeEr } from './er';
import { writeFlowchart } from './flowchart';
import { writeHostShapes } from './host-shapes';
import { writeJourney } from './journey';
import { writeKanban } from './kanban';
import { writeMindmap } from './mindmap';
import { writeRequirement } from './requirement';
import { writeSequence } from './sequence';
import { writeState } from './state';
import { writeTimeline } from './timeline';

/** The Mermaid types a document can be written as. */
export const MERMAID_WRITE_TYPES = [
  'flowchart',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'architecture',
  'requirement',
  'timeline',
  'c4',
  'journey',
  'kanban',
] as const;

/** A Mermaid type a document can be written as. */
export type MermaidWriteType = (typeof MERMAID_WRITE_TYPES)[number];

/** Options for `toMermaid`: the type, and the host's `shapes` as every
 *  consumer takes them, which give each host shape its stand-in. */
export interface ToMermaidOptions extends Pick<DrawingOptions, 'shapes'> {
  /** The type to write. Absent: the Mermaid type the document was read
   *  from (its `notation`) while that type still holds what the document
   *  does, else chosen from the document's `kind` and, for `free` or no
   *  kind, from what it holds. */
  type?: MermaidWriteType;
}

/** What `toMermaid` returns. */
export interface ToMermaidResult {
  /** The type written. */
  type: MermaidWriteType;
  /** The Mermaid text, ending with a line break. */
  text: string;
  /** What the text cannot say as the document says it, in the order found,
   *  each said once. */
  warnings: MermaidWriteWarning[];
  /** The name the text holds each id under that it could not hold as it
   *  is, by the id: `node:3` is written as `node_3`. Read back, the text
   *  gives that name as the element's id. A host that sends the text to be
   *  answered passes this on with the answer (`extend` on a writing), so
   *  the answer's `node_3` is known as `node:3`. Absent when every id is
   *  written as it is. */
  names?: Record<string, string>;
  /** What of the document the text leaves out, from the write itself: the
   *  basis on which one type is weighed against another. A field that only
   *  says how a diagram of this type is shown, which the type has no word
   *  for (a board's reading direction), is warned of and not counted. */
  leftOut: MermaidLeftOut;
}

/** What one write of `toMermaid` leaves out of the document. Nothing in
 *  either list means the text holds the whole document as Mermaid can say
 *  it. */
export interface MermaidLeftOut {
  /** The id of each element the text does not hold, in the order found. */
  readonly elements: readonly string[];
  /** Each kind of field the text does not hold, once, in the words its
   *  `dropped` warning names it by (`A position`, `Host data (meta)`), in
   *  the order found. */
  readonly fields: readonly string[];
}

/** A writer: the document, its warnings, and the class carrying a host's
 *  shape for each node of one, which it writes in its type's own way. */
type Writer = (
  doc: DiagramDoc,
  notes: Notes,
  classes: ReadonlyMap<string, string>
) => string;

const WRITERS: Record<MermaidWriteType, Writer> = {
  flowchart: writeFlowchart,
  sequence: writeSequence,
  class: writeClass,
  er: writeEr,
  state: writeState,
  mindmap: writeMindmap,
  architecture: writeArchitecture,
  requirement: writeRequirement,
  timeline: (doc, notes) => writeTimeline(doc, notes),
  c4: writeC4,
  journey: (doc, notes) => writeJourney(doc, notes),
  kanban: writeKanban,
};

/** The types with no classes, which cannot carry a host shape's name. */
const NO_CLASSES: ReadonlySet<MermaidWriteType> = new Set([
  'sequence',
  'architecture',
  'timeline',
  'c4',
  'journey',
  'kanban',
]);

/** The ids of the nodes held by a group whose own rule places them (a
 *  region, any `layout` but a stack), at any depth. */
function regionMembers(doc: DiagramDoc): Set<string> {
  const groups = doc.groups ?? [];
  const parent = new Map(groups.map(g => [g.id, g]));
  const ruled = (id: string | undefined): boolean => {
    for (let g = id === undefined ? undefined : parent.get(id); g; ) {
      if (g.layout && g.layout.name !== 'stack') return true;
      g = g.group === undefined ? undefined : parent.get(g.group);
    }
    return false;
  };
  return new Set(doc.nodes.filter(n => ruled(n.group)).map(n => n.id));
}

/** The type a document is written as when the caller names none. A
 *  sequence region beside other things does not make the canvas a
 *  sequence diagram: its lifelines and messages are left out of the
 *  choice, so such a canvas is written whole, as a flowchart. */
function chooseType(doc: DiagramDoc, notes: Notes): MermaidWriteType {
  const kind = doc.kind ?? 'free';
  const held = (doc.groups ?? []).length > 0 ? regionMembers(doc) : undefined;
  const sequence =
    doc.nodes.some(n => n.shape === 'lifeline' && !held?.has(n.id)) ||
    doc.edges.some(
      e => e.variant === 'message' && !(held?.has(e.from) && held?.has(e.to))
    );
  if (kind === 'sequence') return 'sequence';
  if ((kind === 'free' || kind === 'flowchart') && isTimelineDoc(doc))
    return 'timeline';
  if (
    kind === 'class' ||
    kind === 'er' ||
    kind === 'state' ||
    kind === 'mindmap'
  )
    return kind;
  if ((kind === 'free' || kind === 'flowchart') && sequence) return 'sequence';
  if (kind === 'network' && doc.nodes.length && fitsArchitecture(doc))
    return 'architecture';
  if (kind === 'network' || kind === 'org')
    notes.add(
      'written-as',
      `Mermaid has no ${kind === 'org' ? 'org chart' : 'network diagram of this form (one needs every edge to name its sides)'}; the document is written as a flowchart.`
    );
  return 'flowchart';
}

/** The Mermaid type the document says it was read from, when it names a
 *  writer. */
function readType(doc: DiagramDoc): MermaidWriteType | undefined {
  const { name, type } = doc?.notation ?? {};
  return name === 'mermaid' &&
    typeof type === 'string' &&
    Object.hasOwn(WRITERS, type)
    ? (type as MermaidWriteType)
    : undefined;
}

/** The Mermaid type a region's rule draws, for the rules that are one. */
const RULE_TYPES: Readonly<Record<string, 'mindmap' | 'sequence'>> = {
  radial: 'mindmap',
  sequence: 'sequence',
};

/**
 * The part of `doc` written when the caller names no type: the one region
 * of a canvas that holds a mind map or a sequence diagram, as that diagram
 * on its own, when nothing else is drawn or the document was read from
 * that type, so a diagram opened in an editor is written back as what it
 * was; with the ids of what lies outside it, which the text leaves out.
 * Undefined where the whole document is written.
 */
function regionScope(
  doc: DiagramDoc
): { doc: DiagramDoc; outside: string[] } | undefined {
  // What is not a document is left to the whole write, which says so.
  if (
    typeof doc !== 'object' ||
    doc === null ||
    !Array.isArray(doc.groups) ||
    !Array.isArray(doc.nodes) ||
    !Array.isArray(doc.edges)
  )
    return undefined;
  try {
    return scopeOf(doc);
  } catch {
    return undefined;
  }
}

function scopeOf(
  doc: DiagramDoc
): { doc: DiagramDoc; outside: string[] } | undefined {
  const groups = doc.groups ?? [];
  const ruled = groups.filter(g => g.layout);
  const group = ruled.length === 1 ? ruled[0] : undefined;
  const type = group?.layout ? RULE_TYPES[group.layout.name] : undefined;
  if (!group || !type || group.group !== undefined) return undefined;
  // The groups inside the region, at any depth.
  const inside = new Set([group.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const g of groups)
      if (!inside.has(g.id) && g.group !== undefined && inside.has(g.group)) {
        inside.add(g.id);
        grew = true;
      }
  }
  const held = (id: string | undefined): boolean =>
    id !== undefined && inside.has(id);
  const loose = <T extends { group?: string }>(el: T): T => {
    if (el.group !== group.id) return el;
    const { group: _g, ...rest } = el;
    return rest as T;
  };
  const nodes = doc.nodes.filter(n => held(n.group));
  const ends = new Set([...nodes.map(n => n.id), ...inside]);
  const edges = doc.edges.filter(e => ends.has(e.from) && ends.has(e.to));
  const outside: string[] = [];
  for (const n of doc.nodes) if (!held(n.group)) outside.push(n.id);
  for (const g of groups) if (!inside.has(g.id)) outside.push(g.id);
  for (const e of doc.edges) {
    if (ends.has(e.from) && ends.has(e.to)) continue;
    // A message outside would shift the indices the region's notes and
    // fragments count by: the whole document is written instead.
    if (e.variant === 'message') return undefined;
    outside.push(e.id);
  }
  if (outside.length > 0 && readType(doc) !== type) return undefined;
  const {
    kind: _k,
    layout: _l,
    direction: _d,
    oneSided: _o,
    groups: _g,
    nodes: _n,
    edges: _e,
    ...fields
  } = doc;
  const scoped: DiagramDoc = {
    ...fields,
    kind: type,
    nodes: nodes.map(loose),
    edges,
  };
  const direction = group.layout?.direction ?? doc.direction;
  if (direction) scoped.direction = direction;
  if (group.layout?.oneSided !== undefined)
    scoped.oneSided = group.layout.oneSided;
  const within = groups.filter(g => g !== group && inside.has(g.id));
  if (within.length > 0) scoped.groups = within.map(loose);
  return { doc: scoped, outside };
}

/** One write: the text, and what it left out. */
interface Written extends ToMermaidResult {
  lost: ReadonlySet<string>;
}

/** What a write gives the caller, with its names when it renamed any. */
function result(out: Written): ToMermaidResult {
  const { lost: _, ...given } = out;
  return given;
}

/** The names of one write, absent when it renamed nothing. */
function namesOf(notes: Notes): Pick<ToMermaidResult, 'names'> {
  return notes.names.size > 0 ? { names: Object.fromEntries(notes.names) } : {};
}

/** The ids of every element of what was given as a document, read with
 *  care, since it may not be one. */
function idsOf(doc: DiagramDoc): string[] {
  try {
    return [...doc.nodes, ...(doc.edges ?? []), ...(doc.groups ?? [])].map(
      e => e.id
    );
  } catch {
    return [];
  }
}

function leftOutOf(notes: Notes): MermaidLeftOut {
  const elements: string[] = [];
  const fields = new Set<string>();
  // A field is lost under `dropped <what>`, or as a warning's own key.
  for (const key of notes.lost) {
    const [code, , message] = key.split('\u0000');
    if (key.startsWith('dropped ')) fields.add(key.slice(8));
    else if (code === 'dropped') fields.add(message as string);
    else if (code !== 'internal-error') elements.push(key);
  }
  return { elements, fields: [...fields] };
}

/** Writes `doc` as `type`, or as the type chosen for it when none is
 *  given; `asked` says the caller named the type. */
function write(
  doc: DiagramDoc,
  options: ToMermaidOptions,
  given: MermaidWriteType | undefined,
  asked: boolean
): Written {
  const notes = new Notes();
  let type: MermaidWriteType = 'flowchart';
  try {
    type = given ?? chooseType(doc, notes);
    const hosts = writeHostShapes(
      doc,
      options.shapes,
      type,
      !NO_CLASSES.has(type),
      notes
    );
    if (
      asked &&
      doc.kind !== undefined &&
      doc.kind !== type &&
      !(
        doc.kind === 'free' ||
        (doc.kind === 'network' && type === 'architecture')
      )
    )
      notes.add(
        'written-as',
        `The ${doc.kind} document is written as a ${type} diagram, as asked.`
      );
    const text = WRITERS[type](hosts.doc, notes, hosts.classes);
    return {
      type,
      text,
      warnings: notes.list,
      ...namesOf(notes),
      leftOut: leftOutOf(notes),
      lost: notes.lost,
    };
  } catch (error) {
    notes.add(
      'internal-error',
      `The writer failed: ${error instanceof Error ? error.message : String(error)}.`
    );
    // A write that failed holds nothing of the document.
    return {
      type,
      text: `${type === 'flowchart' ? 'flowchart' : type}\n`,
      warnings: notes.list,
      leftOut: { elements: idsOf(doc), fields: [] },
      lost: notes.lost,
    };
  }
}

/**
 * Writes a document as Mermaid text, the way a person would write it, so a
 * diagram edited in Drawsmith can go back into a README or a chat.
 *
 * - It never throws. A document it cannot read gives an empty flowchart
 *   and an `internal-error` warning.
 * - The type is `options.type` when given. Otherwise it is the Mermaid type
 *   the document was read from (`doc.notation`), which is how a timeline, a
 *   requirement or C4 diagram, a user journey and a kanban board go back
 *   as what they were. A document edited since may hold what that type
 *   cannot say: when writing it that way leaves out an element or a kind
 *   of field that the type chosen from the document itself keeps, the
 *   chosen type is written instead, with a `written-as` warning.
 * - With neither, the type is chosen from `kind`; a sequence document is
 *   recognised by its lifelines or messages, a timeline by the form the import
 *   gives it (a tree of dashed lines under sections, periods and events),
 *   a network diagram is written
 *   as `architecture-beta` when every edge names its sides, and anything
 *   else no Mermaid type can carry is written as a flowchart, with a
 *   `written-as` warning.
 * - Reading the text back with `fromMermaid` gives the same document, ids
 *   included, except where a warning says otherwise. Ids the import makes
 *   up (`link:3`, `note:0`) never appear in the text; ids that are not
 *   valid Mermaid ids are replaced, with a `renamed-id` warning, and
 *   `names` gives the name each such id is read back under.
 * - Positions, sizes, palette colours, `meta` and every other field Mermaid
 *   cannot carry are left out, with one `dropped` warning per kind of
 *   field.
 * - A node of a host's own shape is written as the built-in its definition
 *   in `options.shapes` names as its `standIn` (a rectangle without one),
 *   with one `stand-in` warning per shape saying what of its nodes is not
 *   carried, and, in every type that has classes, with a class that
 *   carries the shape's name, so `fromMermaid` gives the shape back.
 * - A document that is one mind map or sequence diagram on a free canvas
 *   (a region, as an editor makes of one) is written as that diagram when
 *   nothing else is drawn, or when the document was read from that type;
 *   then whatever lies outside the region is left out with one `skipped`
 *   warning.
 * - The same document always gives the same text.
 */
export function toMermaid(
  doc: DiagramDoc,
  options: ToMermaidOptions = {}
): ToMermaidResult {
  const asked =
    options.type !== undefined && Object.hasOwn(WRITERS, options.type)
      ? options.type
      : undefined;
  const scope = asked === undefined ? regionScope(doc) : undefined;
  if (scope) {
    const out = write(scope.doc, options, undefined, false);
    const first = scope.outside[0];
    out.leftOut = {
      elements: [...out.leftOut.elements, ...scope.outside],
      fields: out.leftOut.fields,
    };
    if (first !== undefined)
      out.warnings.push({
        code: 'skipped',
        severity: 'warning',
        message: `Only the ${out.type === 'mindmap' ? 'mind map' : 'sequence diagram'} is written: ${scope.outside.length === 1 ? `"${first}", which lies outside it, is not written` : `${scope.outside.length} elements outside it, the first "${first}", are not written`}.`,
        id: first,
      });
    return result(out);
  }
  let out = write(doc, options, asked, asked !== undefined);
  const read = asked === undefined ? readType(doc) : undefined;
  if (read !== undefined && read !== out.type) {
    const kept = write(doc, options, read, false);
    const chosen = out;
    if ([...kept.lost].every(l => chosen.lost.has(l))) out = kept;
    else
      out.warnings.push({
        code: 'written-as',
        severity: 'warning',
        message: `The document was read from a ${read} diagram and now holds what one cannot say; it is written as a ${out.type} diagram.`,
      });
  }
  return result(out);
}
