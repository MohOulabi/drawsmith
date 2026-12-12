/* Reading one input as far as the command needs: its text and kind, JSON
   with positions for its errors, and the warnings core gives turned into
   problems with lines and columns. */

import {
  type CliIo,
  type Input,
  type InputFormat,
  readFailure,
  readInput,
} from './files';
import { findJsonError, jsonLocator, type Position } from './json-position';
import type { FileReport, Problem } from './report';

/** A failed report for one input. */
export function failed(
  input: Input,
  problems: Problem[],
  outputs: string[] = []
): FileReport {
  return { file: input.shown, status: 'failed', outputs, problems };
}

/** An input's text and kind, or the report that says why there is none. */
export type Source<
  K extends InputFormat = Exclude<InputFormat, 'drawio' | 'plantuml'>,
> = { ok: true; text: string; kind: K } | { ok: false; report: FileReport };

/** Reads an input that a command draws or checks: Mermaid or a document.
 *  A draw.io file or PlantUML is refused with a word on how to convert
 *  it. `from` says what it holds, as for `readAnySource`. */
export async function readSource(
  input: Input,
  io: CliIo,
  from?: InputFormat
): Promise<Source> {
  const source = await readAnySource(input, io, from);
  if (!source.ok || (source.kind !== 'drawio' && source.kind !== 'plantuml'))
    return source as Source;
  const what = source.kind === 'drawio' ? 'draw.io files are' : 'PlantUML is';
  return {
    ok: false,
    report: failed(input, [
      {
        severity: 'error',
        code: 'convert-first',
        message: `${what} read by convert: drawsmith convert <file> --to json writes the document.`,
      },
    ]),
  };
}

/** Reads an input of any kind. `from` says what it holds; else its name
 *  does; else standard input, or a file whose name says nothing, is JSON
 *  when it starts with `{`, a draw.io file when it starts with `<` (or
 *  draw.io's clipboard text, `%3C`), PlantUML when a line starts with
 *  `@start`, and Mermaid otherwise. */
export async function readAnySource(
  input: Input,
  io: CliIo,
  from?: InputFormat
): Promise<Source<InputFormat>> {
  if (input.path && !input.kind && !from)
    return {
      ok: false,
      report: failed(input, [
        {
          severity: 'error',
          code: 'unknown-kind',
          message:
            'Drawsmith reads Mermaid (.mmd, .mermaid), documents (.json, ' +
            '.drawsmith.json), files of pages (.drawsmith), draw.io files ' +
            '(.drawio, .drawio.xml, .xml) and ' +
            'PlantUML (.puml, .plantuml, .pu). This name is none of them.',
        },
      ]),
    };
  let text: string;
  try {
    text = await readInput(input, io);
  } catch (error) {
    return {
      ok: false,
      report: failed(input, [
        { severity: 'error', code: 'unreadable', message: readFailure(error) },
      ]),
    };
  }
  const kind: InputFormat =
    from ??
    input.kind ??
    (/^\s*\{/.test(text)
      ? 'json'
      : /^\s*(<|%3C)/i.test(text)
        ? 'drawio'
        : /^\s*@start[a-z]/im.test(text)
          ? 'plantuml'
          : 'mermaid');
  return { ok: true, text, kind };
}

/** JSON text read into a value, or the problem with where it is. */
export type JsonRead =
  | { ok: true; value: unknown; locate: (path: string) => Position | undefined }
  | { ok: false; problem: Problem };

/** Reads JSON text. Errors carry a line and column and read the same in
 *  every runtime. `locate` reads the text again only when first asked. */
export function readJson(text: string): JsonRead {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    const found = findJsonError(text);
    return {
      ok: false,
      problem: {
        severity: 'error',
        code: 'invalid-json',
        message: found
          ? `This is not valid JSON: ${found.message}`
          : 'This is not valid JSON.',
        ...(found ? { line: found.line, column: found.column } : {}),
      },
    };
  }
  let locator: ((path: string) => Position | undefined) | undefined;
  return {
    ok: true,
    value,
    locate: path => {
      locator ??= jsonLocator(text);
      return locator(path);
    },
  };
}

/** A problem about a place in a document, at its line and column when the
 *  text says where. The document itself (an empty path) has no place. */
export function atPath(
  problem: Omit<Problem, 'path' | 'line' | 'column'>,
  path: string,
  locate: ((path: string) => Position | undefined) | undefined
): Problem {
  const where = path !== '' && locate ? locate(path) : undefined;
  return {
    ...problem,
    ...(where ? { line: where.line, column: where.column } : {}),
    ...(path !== '' ? { path } : {}),
  };
}

/** A Mermaid reader's warning as a problem. */
export function mermaidProblem(w: {
  code: string;
  message: string;
  severity?: 'warning' | 'info';
  line?: number;
  column?: number;
}): Problem {
  return {
    severity: w.severity ?? 'warning',
    code: w.code,
    message: w.message,
    ...(w.line !== undefined ? { line: w.line } : {}),
    ...(w.column !== undefined ? { column: w.column } : {}),
  };
}

/**
 * Says that a Mermaid type is recognised but not read yet, in place of the
 * reader's own warning about it (`unsupported-diagram`), keeping its place:
 * a warning, or an error with `--strict`.
 */
export function markUnsupported(
  problems: Problem[],
  keyword: string,
  strict: boolean
): void {
  const at = problems.findIndex(p => p.code === UNSUPPORTED);
  const given = at >= 0 ? problems.splice(at, 1)[0] : undefined;
  problems.push({
    severity: strict ? 'error' : 'warning',
    code: UNSUPPORTED,
    message: `Drawsmith does not draw ${keyword} diagrams yet${strict ? '.' : ', so this file was skipped.'}`,
    ...(given?.line !== undefined ? { line: given.line } : {}),
    ...(given?.column !== undefined ? { column: given.column } : {}),
  });
}

/** The Mermaid reader's code for a type it recognises but does not read. */
const UNSUPPORTED = 'unsupported-diagram';

/** Whether a document has nothing to draw, as renderDiagram decides: no
 *  nodes and no groups. */
export function isEmptyDoc(doc: {
  nodes?: unknown;
  groups?: unknown;
}): boolean {
  const count = (list: unknown): number =>
    Array.isArray(list) ? list.length : 0;
  return count(doc.nodes) === 0 && count(doc.groups) === 0;
}

/** The error for text with nothing to draw. */
export function emptyProblem(reason: 'empty' | 'not-mermaid'): Problem {
  return reason === 'not-mermaid'
    ? {
        severity: 'error',
        code: 'not-mermaid',
        message: 'No Mermaid diagram was found in this file.',
      }
    : {
        severity: 'error',
        code: 'empty',
        message: 'There is nothing to draw.',
      };
}
