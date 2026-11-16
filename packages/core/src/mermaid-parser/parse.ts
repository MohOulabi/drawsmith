/**
 * The parser's front door: finds the diagram, reads it with the parser for
 * its type, and never throws.
 */
import { parseArchitecture } from './architecture';
import { parseC4 } from './c4';
import { parseClass } from './class';
import { parseEr } from './er';
import { parseFlowchart } from './flowchart';
import type { TypeParser } from './front';
import { readScanned, scanText } from './front';
import { parseJourney } from './journey';
import { parseKanban } from './kanban';
import { parseMindmap } from './mindmap';
import { parseRequirement } from './requirement';
import { parseSequence } from './sequence';
import { parseState } from './state';
import { parseTimeline } from './timeline';
import type { MermaidType, ParseOptions, ParseResult } from './types';

/** The parser for each type read into a tree. */
const PARSERS: Partial<Record<MermaidType, TypeParser>> = {
  flowchart: parseFlowchart,
  sequence: parseSequence,
  architecture: parseArchitecture,
  class: parseClass,
  er: parseEr,
  state: parseState,
  mindmap: parseMindmap,
  requirement: parseRequirement,
  timeline: parseTimeline,
  c4: parseC4,
  journey: parseJourney,
  kanban: parseKanban,
};

/**
 * Parses Mermaid text: a bare diagram, or a whole chat reply with the
 * diagram in a fenced block and prose around it.
 *
 * - It never throws. Input that is not text, or a bug in the parser, comes
 *   back as a result with a warning.
 * - It is linear in the input. A megabyte parses in tens of milliseconds;
 *   past 200 warnings the rest are only counted.
 * - Flowcharts, sequence, architecture, class, ER, state and C4 diagrams
 *   and mind maps are read into a tree. Every other Mermaid type is recognised by its header and returned as `unsupported`,
 *   with its source, so a caller can hand it to Mermaid itself.
 * - With `streaming`, the text is treated as the start of a longer text: an
 *   unfinished last line is held back, and what has been read keeps its
 *   meaning as more text arrives.
 */
export function parseMermaid(
  text: string,
  options: ParseOptions = {}
): ParseResult {
  const scanned = scanText(text, options);
  return readScanned(
    scanned,
    scanned.type === undefined ? undefined : PARSERS[scanned.type]
  );
}
