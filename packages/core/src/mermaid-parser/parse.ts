/**
 * The parser's front door: finds the diagram, reads it with the parser for
 * its type, and never throws.
 */
import { parseArchitecture } from './architecture';
import { parseClass } from './class';
import { parseEr } from './er';
import { parseFlowchart } from './flowchart';
import { parseMindmap } from './mindmap';
import type { Scan } from './scan';
import { scan } from './scan';
import { parseSequence } from './sequence';
import type { Source } from './source';
import { createSource, finishWarnings, span, warn } from './source';
import { parseState } from './state';
import type { MermaidType, ParseOptions, ParseResult } from './types';

/** The parser for each type read into a tree. */
const PARSERS: Partial<
  Record<MermaidType, (src: Source, sc: Scan) => ParseResult>
> = {
  flowchart: parseFlowchart,
  sequence: parseSequence,
  architecture: parseArchitecture,
  class: parseClass,
  er: parseEr,
  state: parseState,
  mindmap: parseMindmap,
};

/**
 * Parses Mermaid text: a bare diagram, or a whole chat reply with the
 * diagram in a fenced block and prose around it.
 *
 * - It never throws. Input that is not text, or a bug in the parser, comes
 *   back as a result with a warning.
 * - It is linear in the input. A megabyte parses in tens of milliseconds;
 *   past 200 warnings the rest are only counted.
 * - Flowcharts, sequence, architecture, class, ER and state diagrams and
 *   mind maps are read into a tree. Every other Mermaid type is recognised by its header and returned as `unsupported`,
 *   with its source, so a caller can hand it to Mermaid itself.
 * - With `streaming`, the text is treated as the start of a longer text: an
 *   unfinished last line is held back, and what has been read keeps its
 *   meaning as more text arrives.
 */
export function parseMermaid(
  text: string,
  options: ParseOptions = {}
): ParseResult {
  const input = typeof text === 'string' ? text : '';
  const src = createSource(input, options.streaming === true);
  try {
    return parse(src);
  } catch (error) {
    src.warnings.length = 0;
    warn(
      src,
      'internal-error',
      'warning',
      `The parser failed: ${error instanceof Error ? error.message : String(error)}.`,
      span(src, 0, 0)
    );
    return { type: 'none', reason: 'not-mermaid', warnings: src.warnings };
  }
}

function parse(src: Source): ParseResult {
  const sc = scan(src);
  const r = read(src, sc);
  if (src.streaming && sc.reachesEnd) r.partial = true;
  return r;
}

function read(src: Source, sc: Scan): ParseResult {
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
  const parser = PARSERS[h.type];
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
