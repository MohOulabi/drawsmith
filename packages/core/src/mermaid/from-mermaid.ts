/**
 * Mermaid text to a Drawsmith document.
 */

import type {
  ArchitectureDiagram,
  ClassDiagram,
  ErDiagram,
  FlowchartDiagram,
  MermaidType,
  MindmapDiagram,
  ParseResult,
  SequenceDiagram,
  StateDiagram,
} from '../mermaid-parser';
import { parseMermaid } from '../mermaid-parser';
import type { DiagramDoc } from '../model/types';
import { architectureToDoc } from './architecture';
import { classToDoc } from './class';
import { erToDoc } from './er';
import { flowchartToDoc } from './flowchart';
import { mindmapToDoc } from './mindmap';
import { sequenceToDoc } from './sequence';
import { stateToDoc } from './state';
import type { MermaidWarning, Warnings } from './warnings';
import { addWarning, mergeWarnings } from './warnings';

/** Options for `fromMermaid`. */
export interface FromMermaidOptions {
  /**
   * The text is the start of a longer text still arriving, such as a
   * model's reply being streamed. An unfinished last line is held back, and
   * nothing still open at the end is reported. Every id in the document
   * keeps its meaning as more text arrives: a node stays that node (or, if a
   * later `subgraph` line opens it, becomes that group), and an edge keeps
   * its ends. Default false.
   */
  streaming?: boolean;
}

/** A diagram that was read into a document. */
export interface MermaidImported {
  status: 'ok';
  /** The Mermaid type read. */
  type: MermaidTree['type'];
  /** A valid version 1 document with no positions: lay it out to draw it.
   *  `coerceDoc` returns it unchanged. */
  doc: DiagramDoc;
  /** What was skipped, approximated or repaired, in source order. */
  warnings: MermaidWarning[];
  /** The parse tree, with every statement's place in the source. */
  tree: MermaidTree;
  /** See `MermaidEmpty`. */
  partial?: true;
}

/** A parse tree of a type `fromMermaid` reads into a document. */
export type MermaidTree =
  | FlowchartDiagram
  | SequenceDiagram
  | ArchitectureDiagram
  | ClassDiagram
  | ErDiagram
  | StateDiagram
  | MindmapDiagram;

/** A Mermaid diagram of a type that is recognised but not read yet. */
export interface MermaidUnsupported {
  status: 'unsupported';
  /** Which type it is: `gantt`, `pie`, `timeline`, ... */
  type: MermaidType;
  /** The header keyword as written (`stateDiagram-v2`). */
  keyword: string;
  /** The diagram text from its header on, without a fence or prose around
   *  it, ready to hand to Mermaid itself. */
  source: string;
  warnings: MermaidWarning[];
  /** See `MermaidEmpty`. */
  partial?: true;
}

/** No diagram: no text, or no Mermaid header in it. */
export interface MermaidEmpty {
  status: 'empty';
  /** `empty` when there is no text (streaming: none complete yet),
   *  `not-mermaid` when there is text but no diagram header. */
  reason: 'empty' | 'not-mermaid';
  warnings: MermaidWarning[];
  /**
   * Only with `streaming`: the text may still become a diagram, or more of
   * one, because the diagram (or the search for one) runs to the end of
   * the text with no fence closing it. So prose before the fence, a fence
   * half written and a header with nothing under it are `empty` and
   * `partial`: not a diagram yet. Absent, the result is final: the text
   * was read as complete, or a closed fence held no diagram, and more
   * text would not change it. Every result carries it the same way.
   */
  partial?: true;
}

/** What `fromMermaid` returns. */
export type MermaidImport = MermaidImported | MermaidUnsupported | MermaidEmpty;

/**
 * Reads Mermaid text, bare or inside a chat reply, into a Drawsmith document.
 *
 * - It never throws.
 * - Flowcharts (`flowchart`, `graph`), sequence diagrams
 *   (`sequenceDiagram`), architecture diagrams (`architecture-beta`), class
 *   diagrams (`classDiagram`), ER diagrams (`erDiagram`), state diagrams
 *   (`stateDiagram`) and mind maps (`mindmap`) become documents. Other Mermaid types come back as
 *   `unsupported`, naming the type; text with no diagram as `empty`.
 * - Mermaid ids are kept verbatim. Flowchart edges take their Mermaid edge
 *   id (`e1@-->`) or else `link:<n>`, where `n` counts every link from 0 in
 *   source order as `linkStyle` does; subgraphs without an id get
 *   `subgraph:<n>`. In a sequence diagram, messages, fragments, activation
 *   bars, notes and boxes are `message:<n>`, `fragment:<n>`,
 *   `activation:<n>`, `note:<n>` and `box:<n>`. Class and ER relations and
 *   state transitions are `link:<n>`, class and state notes `note:<n>` and
 *   the edges tying a note to its element `note-link:<n>`; a state
 *   diagram's `[*]` is `start:<scope>` or `end:<scope>`, where the scope is
 *   empty for the diagram and the composite state's id inside one (with
 *   `:<n>` for its concurrent region n). A mind map node keeps the id
 *   written before its shape; one with none, or with an id an earlier node
 *   already has, is `node:<n>`, and the edge to each child `link:<n>`. No Mermaid id contains `:` (a
 *   quoted ER name or backtick class name that does is wrapped in double
 *   quotes), so these never collide with one, and the same text always
 *   gives the same ids.
 * - Whatever Mermaid allows that the document cannot express is reported as
 *   a warning, never invented or dropped silently.
 */
export function fromMermaid(
  text: string,
  options: FromMermaidOptions = {}
): MermaidImport {
  const parsed = parseMermaid(text, {
    streaming: options.streaming === true,
  });
  const own: Warnings = { list: [], dropped: 0 };
  try {
    return convert(parsed, own, options.streaming === true);
  } catch (error) {
    const at = {
      start: 0,
      end: 0,
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 1,
    };
    const failed: Warnings = { list: [], dropped: 0 };
    addWarning(
      failed,
      'internal-error',
      'warning',
      `The import failed: ${error instanceof Error ? error.message : String(error)}.`,
      at
    );
    return { status: 'empty', reason: 'not-mermaid', warnings: failed.list };
  }
}

function convert(
  parsed: ParseResult,
  own: Warnings,
  streaming: boolean
): MermaidImport {
  const r = read(parsed, own, streaming);
  if (parsed.partial) r.partial = true;
  return r;
}

function read(
  parsed: ParseResult,
  own: Warnings,
  streaming: boolean
): MermaidImport {
  switch (parsed.type) {
    case 'flowchart':
    case 'sequence':
    case 'architecture':
    case 'class':
    case 'er':
    case 'state':
    case 'mindmap':
      return {
        status: 'ok',
        type: parsed.type,
        doc: toDoc(parsed, own, streaming),
        warnings: mergeWarnings(parsed.warnings, own),
        tree: parsed,
      };
    case 'unsupported':
      return {
        status: 'unsupported',
        type: parsed.mermaidType,
        keyword: parsed.keyword,
        source: parsed.source,
        warnings: mergeWarnings(parsed.warnings, own),
      };
    case 'none':
      return {
        status: 'empty',
        reason: parsed.reason,
        warnings: mergeWarnings(parsed.warnings, own),
      };
  }
}

function toDoc(
  tree: MermaidTree,
  own: Warnings,
  streaming: boolean
): DiagramDoc {
  switch (tree.type) {
    case 'flowchart':
      return flowchartToDoc(tree, own);
    case 'sequence':
      return sequenceToDoc(tree, own, streaming);
    case 'architecture':
      return architectureToDoc(tree, own);
    case 'class':
      return classToDoc(tree, own);
    case 'er':
      return erToDoc(tree, own);
    case 'state':
      return stateToDoc(tree, own);
    case 'mindmap':
      return mindmapToDoc(tree, own);
  }
}
