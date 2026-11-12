/**
 * Mermaid text to a Drawsmith document.
 */

import type {
  ArchitectureDiagram,
  FlowchartDiagram,
  MermaidType,
  ParseResult,
} from '../mermaid-parser';
import { parseMermaid } from '../mermaid-parser';
import type { DiagramDoc } from '../model/types';
import { architectureToDoc } from './architecture';
import { flowchartToDoc } from './flowchart';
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
  type: 'flowchart' | 'architecture';
  /** A valid version 1 document with no positions: lay it out to draw it.
   *  `coerceDoc` returns it unchanged. */
  doc: DiagramDoc;
  /** What was skipped, approximated or repaired, in source order. */
  warnings: MermaidWarning[];
  /** The parse tree, with every statement's place in the source. */
  tree: FlowchartDiagram | ArchitectureDiagram;
}

/** A Mermaid diagram of a type that is recognised but not read yet. */
export interface MermaidUnsupported {
  status: 'unsupported';
  /** Which type it is: `sequence`, `class`, `er`, `state`, `mindmap`, ... */
  type: MermaidType;
  /** The header keyword as written (`stateDiagram-v2`). */
  keyword: string;
  /** The diagram text from its header on, without a fence or prose around
   *  it, ready to hand to Mermaid itself. */
  source: string;
  warnings: MermaidWarning[];
}

/** No diagram: no text, or no Mermaid header in it. */
export interface MermaidEmpty {
  status: 'empty';
  /** `empty` when there is no text (streaming: none complete yet),
   *  `not-mermaid` when there is text but no diagram header. */
  reason: 'empty' | 'not-mermaid';
  warnings: MermaidWarning[];
}

/** What `fromMermaid` returns. */
export type MermaidImport = MermaidImported | MermaidUnsupported | MermaidEmpty;

/**
 * Reads Mermaid text, bare or inside a chat reply, into a Drawsmith document.
 *
 * - It never throws.
 * - Flowcharts (`flowchart`, `graph`) and architecture diagrams
 *   (`architecture-beta`) become documents. Other Mermaid types come back as
 *   `unsupported`, naming the type; text with no diagram as `empty`.
 * - Mermaid ids are kept verbatim. Edges take their Mermaid edge id
 *   (`e1@-->`) or else `link:<n>`, where `n` counts every link from 0 in
 *   source order as `linkStyle` does; subgraphs without an id get
 *   `subgraph:<n>`. No Mermaid id contains `:`, so these never collide with
 *   one, and the same text always gives the same ids.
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
    return convert(parsed, own);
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

function convert(parsed: ParseResult, own: Warnings): MermaidImport {
  switch (parsed.type) {
    case 'flowchart': {
      const doc = flowchartToDoc(parsed, own);
      return {
        status: 'ok',
        type: 'flowchart',
        doc,
        warnings: mergeWarnings(parsed.warnings, own),
        tree: parsed,
      };
    }
    case 'architecture': {
      const doc = architectureToDoc(parsed, own);
      return {
        status: 'ok',
        type: 'architecture',
        doc,
        warnings: mergeWarnings(parsed.warnings, own),
        tree: parsed,
      };
    }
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
