/**
 * Parsing in two steps, so that the parser for a diagram's type can be
 * chosen (or loaded) once its header is known: `scanText` finds the diagram
 * and its header, and `readScanned` reads the body with the parser given
 * for that type. It imports no type's parser, so a caller that loads them
 * one at a time carries none it does not use.
 */
import type { Scan } from './scan';
import { scan } from './scan';
import type { Source } from './source';
import { createSource, finishWarnings, span, warn } from './source';
import type { MermaidType, ParseOptions, ParseResult } from './types';

/** Reads the body of one type of diagram, once the front end has found
 *  it. */
export type TypeParser = (src: Source, sc: Scan) => ParseResult;

/** A text whose diagram has been found, waiting to be read. */
export interface ScannedText {
  /** The type the header names, or undefined with no header. */
  type: MermaidType | undefined;
  /** The state the parser for the type carries on with. */
  src: Source;
  /** What the front end found; undefined when the front end itself failed. */
  sc: Scan | undefined;
}

/**
 * Finds the diagram in `text` (a fence, front matter, prose) and its header.
 * Never throws: a failure is kept, and `readScanned` reports it.
 */
export function scanText(
  text: string,
  options: ParseOptions = {}
): ScannedText {
  const input = typeof text === 'string' ? text : '';
  const src = createSource(input, options.streaming === true);
  try {
    const sc = scan(src);
    return { type: sc.header?.type, src, sc };
  } catch (error) {
    failed(src, error);
    return { type: undefined, src, sc: undefined };
  }
}

/**
 * Reads a scanned text with `parser`, the parser for its type, or as a type
 * that is recognised but not read when there is none. Never throws, and
 * gives exactly what `parseMermaid` gives with the same parser.
 */
export function readScanned(
  scanned: ScannedText,
  parser: TypeParser | undefined
): ParseResult {
  const { src, sc } = scanned;
  if (!sc)
    return { type: 'none', reason: 'not-mermaid', warnings: src.warnings };
  try {
    const r = read(src, sc, parser);
    if (src.streaming && sc.reachesEnd) r.partial = true;
    return r;
  } catch (error) {
    failed(src, error);
    return { type: 'none', reason: 'not-mermaid', warnings: src.warnings };
  }
}

/** Leaves the one warning that says the parser failed. */
function failed(src: Source, error: unknown): void {
  src.warnings.length = 0;
  warn(
    src,
    'internal-error',
    'warning',
    `The parser failed: ${error instanceof Error ? error.message : String(error)}.`,
    span(src, 0, 0)
  );
}

function read(
  src: Source,
  sc: Scan,
  parser: TypeParser | undefined
): ParseResult {
  const h = sc.header;
  if (!h) {
    if (!sc.sawText && !src.warnings.length && !sc.pending)
      warn(
        src,
        'empty-input',
        'warning',
        'There is no Mermaid text.',
        span(src, 0, 0)
      );
    return {
      type: 'none',
      reason: sc.sawText ? 'not-mermaid' : 'empty',
      warnings: sorted(src),
    };
  }
  if (parser) {
    const d = parser(src, sc);
    d.warnings = sorted(src);
    return d;
  }
  const end = sc.to > sc.from ? sc.to : h.line + 1;
  const last = src.lineStarts[end];
  const source = src.text
    .slice(
      src.lineStarts[h.line],
      last === undefined ? src.text.length : last - 1
    )
    .replace(/\r$/, '');
  warn(
    src,
    'unsupported-diagram',
    'warning',
    `"${h.keyword}" diagrams are not supported yet.`,
    h.span
  );
  return {
    type: 'unsupported',
    mermaidType: h.type,
    keyword: h.keyword,
    headerSpan: h.span,
    fenced: sc.fenced,
    ...(sc.frontMatter ? { frontMatter: sc.frontMatter } : {}),
    directives: sc.directives,
    ...(sc.pending ? { pending: sc.pending } : {}),
    source,
    warnings: sorted(src),
  };
}

/** The warnings in source order; equal starts keep the order found. */
function sorted(src: Source): ReturnType<typeof finishWarnings> {
  return finishWarnings(src)
    .map((w, i) => [w, i] as const)
    .sort((x, y) => x[0].start - y[0].start || x[1] - y[1])
    .map(x => x[0]);
}
