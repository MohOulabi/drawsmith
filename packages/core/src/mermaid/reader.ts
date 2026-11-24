/**
 * What every way of reading Mermaid shares once the text is parsed: the
 * adapter for its type turns the tree into a document, and the statuses and
 * warnings are put together.
 * It imports no type's parser or adapter: they are handed in, so
 * `fromMermaid` can hold them all and `loadMermaid` load one at a time.
 */
import type { ParseResult, TypeParser } from '../mermaid-parser';
import type { DiagramDoc } from '../model/types';
import type { FromMermaidResult, MermaidTree } from './from-mermaid';
import type { Warnings } from './warnings';
import { addWarning, mergeWarnings } from './warnings';

/** The Mermaid types read into a document. */
export type ReadType = MermaidTree['type'];

/** Turns the tree of a type read into a document, adding its own
 *  warnings. */
export type ToDoc = (
  tree: MermaidTree,
  w: Warnings,
  streaming: boolean
) => DiagramDoc;

/** The parser and the adapter for one Mermaid type. */
export interface MermaidReader {
  parse: TypeParser;
  toDoc: ToDoc;
}

/** Where the start of the text is, for warnings about the whole of it. */
const START = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};

/**
 * Turns a parse into what `fromMermaid` returns, with the adapter for its
 * type. Never throws.
 */
export function readParsed(
  parsed: ParseResult,
  toDoc: ToDoc,
  streaming: boolean
): FromMermaidResult {
  const own: Warnings = { list: [], dropped: 0 };
  try {
    const r = read(parsed, own, streaming, toDoc);
    if (parsed.partial) r.partial = true;
    return r;
  } catch (error) {
    const failed: Warnings = { list: [], dropped: 0 };
    addWarning(
      failed,
      'internal-error',
      'warning',
      `The import failed: ${error instanceof Error ? error.message : String(error)}.`,
      START
    );
    return { status: 'empty', reason: 'not-mermaid', warnings: failed.list };
  }
}

/** What reading gives when the reader for a type could not be loaded: a
 *  final failure with a warning that says so, never a throw. */
export function readerNotLoaded(
  type: ReadType,
  error: unknown
): FromMermaidResult {
  const failed: Warnings = { list: [], dropped: 0 };
  addWarning(
    failed,
    'reader-not-loaded',
    'warning',
    `The reader for ${type} diagrams could not be loaded: ${error instanceof Error ? error.message : String(error)}.`,
    START
  );
  return { status: 'empty', reason: 'not-mermaid', warnings: failed.list };
}

function read(
  parsed: ParseResult,
  own: Warnings,
  streaming: boolean,
  toDoc: ToDoc
): FromMermaidResult {
  switch (parsed.type) {
    case 'flowchart':
    case 'sequence':
    case 'architecture':
    case 'class':
    case 'er':
    case 'state':
    case 'mindmap':
    case 'requirement':
    case 'timeline':
    case 'c4':
    case 'journey':
    case 'kanban':
      return {
        status: 'ok',
        type: parsed.type,
        // Where the document came from, said here once for every type, so
        // a writer can give the text back in the type it was read as.
        doc: {
          ...toDoc(parsed, own, streaming),
          notation: {
            name: 'mermaid',
            type: parsed.type,
            ...(parsed.type === 'c4' ? { variant: parsed.keyword } : {}),
          },
        },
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
