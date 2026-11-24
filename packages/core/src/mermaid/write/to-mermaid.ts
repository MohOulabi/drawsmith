/**
 * A document to Mermaid text.
 */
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
import { isTimelineDoc, writeTimeline } from './timeline';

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

/** The type a document is written as when the caller names none. */
function chooseType(doc: DiagramDoc, notes: Notes): MermaidWriteType {
  const kind = doc.kind ?? 'free';
  const sequence =
    doc.nodes.some(n => n.shape === 'lifeline') ||
    doc.edges.some(e => e.variant === 'message');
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

/** One write: the text, and what it left out. */
interface Written extends ToMermaidResult {
  lost: ReadonlySet<string>;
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
    return { type, text, warnings: notes.list, lost: notes.lost };
  } catch (error) {
    notes.add(
      'internal-error',
      `The writer failed: ${error instanceof Error ? error.message : String(error)}.`
    );
    return {
      type,
      text: `${type === 'flowchart' ? 'flowchart' : type}\n`,
      warnings: notes.list,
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
 *   valid Mermaid ids are replaced, with a `renamed-id` warning.
 * - Positions, sizes, palette colours, `meta` and every other field Mermaid
 *   cannot carry are left out, with one `dropped` warning per kind of
 *   field.
 * - A node of a host's own shape is written as the built-in its definition
 *   in `options.shapes` names as its `standIn` (a rectangle without one),
 *   with one `stand-in` warning per shape saying what of its nodes is not
 *   carried, and, in every type that has classes, with a class that
 *   carries the shape's name, so `fromMermaid` gives the shape back.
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
  let out = write(doc, options, asked, asked !== undefined);
  const read = asked === undefined ? readType(doc) : undefined;
  if (read !== undefined && read !== out.type) {
    const kept = write(doc, options, read, false);
    const chosen = out;
    if ([...kept.lost].every(l => chosen.lost.has(l))) out = kept;
    else
      out.warnings.push({
        code: 'written-as',
        message: `The document was read from a ${read} diagram and now holds what one cannot say; it is written as a ${out.type} diagram.`,
      });
  }
  return { type: out.type, text: out.text, warnings: out.warnings };
}
