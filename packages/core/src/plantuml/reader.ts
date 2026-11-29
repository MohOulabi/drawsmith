/**
 * What every way of reading PlantUML shares: finding the diagram, telling
 * its type, setting skinparam aside, and putting the result together once
 * the reader for its type has made the document. It imports no type's
 * reader: they are handed in, so `fromPlantUML` can hold them all and
 * `loadPlantUML` load one at a time.
 */
import type { Warnings } from '../mermaid/warnings';
import type { Span } from '../mermaid-parser';
import type { DiagramDoc } from '../model/types';
import type { Walk } from './common';
import { walk } from './common';
import type { UmlType } from './detect';
import { detectUml } from './detect';
import { findBlock } from './source';
import { styleNotes, takeSkin } from './style';
import type { PlantUMLWarning } from './warnings';
import { finish, sayer } from './warnings';

/** The PlantUML types read into a document. */
export const PLANTUML_TYPES = [
  'sequence',
  'class',
  'activity',
  'state',
  'component',
  'deployment',
  'usecase',
  'er',
  'mindmap',
  'wbs',
] as const;

/** A PlantUML type read into a document. */
export type PlantUMLType = (typeof PLANTUML_TYPES)[number];

/** A diagram that was read into a document. */
export interface PlantUMLImported {
  status: 'ok';
  /** The PlantUML type read. */
  type: PlantUMLType;
  /** A valid version 1 document with no positions: lay it out to draw
   *  it. `coerceDoc` returns it unchanged. Its `notation` is
   *  `{ name: 'plantuml', type }`. */
  doc: DiagramDoc;
  /** What was skipped, approximated or repaired, in source order. */
  warnings: PlantUMLWarning[];
}

/** A PlantUML diagram of a type that is recognised and not read. */
export interface PlantUMLUnsupported {
  status: 'unsupported';
  /** Which type it is: `gantt`, `json`, `timing`, `object`... */
  type: string;
  /** The `@start` line's word as written, such as `@startgantt`. */
  keyword: string;
  warnings: PlantUMLWarning[];
}

/** No diagram: no text, or no `@start` line in it. */
export interface PlantUMLEmpty {
  status: 'empty';
  /** `empty` when there is no text, `not-plantuml` when there is text but
   *  no `@start` line. */
  reason: 'empty' | 'not-plantuml';
  warnings: PlantUMLWarning[];
}

/** What `fromPlantUML` returns. */
export type FromPlantUMLResult =
  | PlantUMLImported
  | PlantUMLUnsupported
  | PlantUMLEmpty;

/** Options for `fromPlantUML`. None yet: the object is there so options
 *  can be added without changing the call. */
export type FromPlantUMLOptions = Record<string, never>;

const START: Span = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};

/** The words `@start` may be followed by that name a type not read. */
const OTHER_STARTS: Record<string, string> = {
  gantt: 'gantt',
  json: 'json',
  yaml: 'yaml',
  salt: 'salt',
  ditaa: 'ditaa',
  dot: 'dot',
  math: 'math',
  latex: 'latex',
  regex: 'regex',
  ebnf: 'ebnf',
  creole: 'creole',
  board: 'board',
  chronology: 'chronology',
  files: 'files',
  chen: 'chen',
  nwdiag: 'network',
  wire: 'wire',
  timing: 'timing',
  git: 'git',
  flow: 'flow',
  project: 'project',
  sprite: 'sprite',
  def: 'def',
  jcckit: 'jcckit',
};

/** How each `@startuml` type not read is named. */
const UML_NAMES: Partial<Record<UmlType, string>> = {
  object: 'object diagrams',
  timing: 'timing diagrams',
  'activity-legacy': 'activity diagrams in the older syntax, with (*)',
  gantt: 'Gantt charts',
  network: 'network diagrams',
  salt: 'wireframes (salt)',
  json: 'JSON data',
  yaml: 'YAML data',
  archimate: 'ArchiMate diagrams',
};

/** The reader each type is read by: a file of its own, which
 *  `loadPlantUML` loads on demand. */
export type ReaderName =
  | 'sequence'
  | 'class'
  | 'activity'
  | 'state'
  | 'boxes'
  | 'er'
  | 'tree';

export const READER_OF: Record<PlantUMLType, ReaderName> = {
  sequence: 'sequence',
  class: 'class',
  activity: 'activity',
  state: 'state',
  component: 'boxes',
  deployment: 'boxes',
  usecase: 'boxes',
  er: 'er',
  mindmap: 'tree',
  wbs: 'tree',
};

/** Makes the document of a type from the diagram's lines, adding its own
 *  warnings. */
export type PlantReader = (
  walk: Walk,
  warnings: Warnings,
  type: PlantUMLType
) => DiagramDoc;

/** A text found to hold a type that is read, waiting for its reader. */
export interface Started {
  status: 'started';
  type: PlantUMLType;
  /** Reads the diagram with the reader for its type. Never throws. */
  finish(reader: PlantReader): FromPlantUMLResult;
}

/** A failure as a result, never a throw. */
function failed(
  message: string,
  code: 'internal-error' | 'reader-not-loaded' = 'internal-error'
): FromPlantUMLResult {
  const w: Warnings = { list: [], dropped: 0 };
  sayer(w)(code, 'warning', message, START);
  return { status: 'empty', reason: 'not-plantuml', warnings: finish(w) };
}

function why(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What reading gives when the reader for a type could not be loaded (a
 *  dropped connection, a missing file): a final failure that says so. */
export function readerNotLoaded(
  type: PlantUMLType,
  error: unknown
): FromPlantUMLResult {
  return failed(
    `The reader for PlantUML ${type} diagrams could not be loaded: ${why(error)}.`,
    'reader-not-loaded'
  );
}

/**
 * Finds the diagram in a text and tells its type: a final result when
 * there is nothing to read, or the type and a way to finish once its
 * reader is at hand. Never throws.
 */
export function startPlantUML(text: string): FromPlantUMLResult | Started {
  try {
    return start(text);
  } catch (error) {
    return failed(`The import failed: ${why(error)}.`);
  }
}

function start(text: string): FromPlantUMLResult | Started {
  const w: Warnings = { list: [], dropped: 0 };
  const say = sayer(w);
  if (!text.trim()) {
    say('empty-input', 'info', 'There is no text.', START);
    return { status: 'empty', reason: 'empty', warnings: finish(w) };
  }
  const block = findBlock(text, say);
  if (!block) {
    say(
      'no-diagram',
      'warning',
      'There is no "@startuml" (or other "@start") line, so no PlantUML diagram was found.',
      START
    );
    return { status: 'empty', reason: 'not-plantuml', warnings: finish(w) };
  }
  const keyword = `@start${block.keyword}`;
  const unsupported = (type: string, name: string): FromPlantUMLResult => {
    say(
      'unsupported-diagram',
      'warning',
      `Drawsmith does not read ${name}, so nothing was drawn.`,
      block.header
    );
    return { status: 'unsupported', type, keyword, warnings: finish(w) };
  };
  const other = OTHER_STARTS[block.keyword];
  if (other) return unsupported(other, `${other} diagrams`);
  const tree = block.keyword === 'mindmap' || block.keyword === 'wbs';
  if (block.keyword !== 'uml' && !tree)
    return unsupported(block.keyword, `"${keyword}" diagrams`);

  const styled = styleNotes(say);
  const { rest, skin } = takeSkin(block.lines, say, styled);
  const found: UmlType | 'mindmap' | 'wbs' = tree
    ? (block.keyword as 'mindmap' | 'wbs')
    : detectUml(rest);
  const unread = tree ? undefined : UML_NAMES[found as UmlType];
  if (unread) return unsupported(found, unread);
  const type = found as PlantUMLType;
  return {
    status: 'started',
    type,
    finish(reader) {
      try {
        const walker = walk(rest, say, styled, skin);
        const doc = reader(walker, w, type);
        const background = skin.color('backgroundcolor');
        skin.finish();
        if (walker.direction && !doc.direction && doc.kind !== 'sequence')
          doc.direction = walker.direction;
        return {
          status: 'ok',
          type,
          doc: {
            ...doc,
            ...(background ? { background } : {}),
            // Where the document came from, said here once for every
            // type, so a writer can tell what it was read as.
            notation: { name: 'plantuml', type },
          },
          warnings: finish(w),
        };
      } catch (error) {
        return failed(`The import failed: ${why(error)}.`);
      }
    },
  };
}
