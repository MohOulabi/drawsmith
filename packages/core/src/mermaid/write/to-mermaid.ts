/**
 * A document to Mermaid text.
 */
import type { DiagramDoc } from '../../model/types';
import { fitsArchitecture, writeArchitecture } from './architecture';
import { writeClass } from './class';
import type { MermaidWriteWarning } from './common';
import { Notes } from './common';
import { writeEr } from './er';
import { writeFlowchart } from './flowchart';
import { writeMindmap } from './mindmap';
import { writeSequence } from './sequence';
import { writeState } from './state';

/** The Mermaid types a document can be written as. */
export const MERMAID_WRITE_TYPES = [
  'flowchart',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'architecture',
] as const;

/** A Mermaid type a document can be written as. */
export type MermaidWriteType = (typeof MERMAID_WRITE_TYPES)[number];

/** Options for `toMermaid`. */
export interface ToMermaidOptions {
  /** The type to write. Absent: chosen from the document's `kind` and, for
   *  `free` or no kind, from what it holds. */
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

const WRITERS: Record<
  MermaidWriteType,
  (doc: DiagramDoc, notes: Notes) => string
> = {
  flowchart: writeFlowchart,
  sequence: writeSequence,
  class: writeClass,
  er: writeEr,
  state: writeState,
  mindmap: writeMindmap,
  architecture: writeArchitecture,
};

/** The type a document is written as when the caller names none. */
function chooseType(doc: DiagramDoc, notes: Notes): MermaidWriteType {
  const kind = doc.kind ?? 'free';
  const sequence =
    doc.nodes.some(n => n.shape === 'lifeline') ||
    doc.edges.some(e => e.variant === 'message');
  if (kind === 'sequence') return 'sequence';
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

/**
 * Writes a document as Mermaid text, the way a person would write it, so a
 * diagram edited in Drawsmith can go back into a README or a chat.
 *
 * - It never throws. A document it cannot read gives an empty flowchart
 *   and an `internal-error` warning.
 * - The type comes from `kind` (or `options.type`); a sequence document is
 *   recognised by its lifelines or messages, a network diagram is written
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
 * - The same document always gives the same text.
 */
export function toMermaid(
  doc: DiagramDoc,
  options: ToMermaidOptions = {}
): ToMermaidResult {
  const notes = new Notes();
  let type: MermaidWriteType = 'flowchart';
  try {
    type =
      options.type !== undefined && options.type in WRITERS
        ? options.type
        : chooseType(doc, notes);
    if (
      options.type !== undefined &&
      doc.kind !== undefined &&
      doc.kind !== options.type &&
      !(
        doc.kind === 'free' ||
        (doc.kind === 'network' && type === 'architecture')
      )
    )
      notes.add(
        'written-as',
        `The ${doc.kind} document is written as a ${type} diagram, as asked.`
      );
    const text = WRITERS[type](doc, notes);
    return { type, text, warnings: notes.list };
  } catch (error) {
    notes.add(
      'internal-error',
      `The writer failed: ${error instanceof Error ? error.message : String(error)}.`
    );
    return {
      type,
      text: `${type === 'flowchart' ? 'flowchart' : type}\n`,
      warnings: notes.list,
    };
  }
}
