/* What a command says about its inputs: one record per file with its
   problems, written as lines for a person, as GitHub annotations in a
   workflow, and as one JSON object for a machine. */

/** How bad a problem is. `info` lines are shown only with `--verbose`. */
export type Severity = 'error' | 'warning' | 'info';

/** One thing said about an input. */
export interface Problem {
  severity: Severity;
  /** Stable: a code from Drawsmith's reader, validator or layout, or one
   *  of the command line's own. */
  code: string;
  /** A sentence for people. Not stable. */
  message: string;
  /** Where in the file, counted from 1, when it is known. */
  line?: number;
  column?: number;
  /** Where in a document, as `nodes[3].shape`. */
  path?: string;
  /** The id of the element it is about. */
  id?: string;
  /** In a file of pages, the id of the page it is about. */
  page?: string;
}

/** The command's own problem codes. */
export const CLI_CODES: readonly string[] = [
  'no-match',
  'unreadable',
  'unknown-kind',
  'invalid-json',
  'not-a-document',
  'empty',
  'not-mermaid',
  'invalid',
  'output-clash',
  'overwrites-input',
  'write-failed',
  'encode-failed',
  'same-kind',
  'not-positioned',
  'not-drawio',
  'convert-first',
  'not-plantuml',
  'no-page',
  'page-needed',
];

/** What happened to one input. */
export type FileStatus = 'ok' | 'unchanged' | 'skipped' | 'failed';

/** One input and what came of it. */
export interface FileReport {
  /** The input as shown: relative to the working folder with forward
   *  slashes, or `-` for standard input. */
  file: string;
  status: FileStatus;
  /** The files written, shown the same way; `-` for standard output. */
  outputs: string[];
  problems: Problem[];
}

/** The whole run, as `--json` prints it. */
export interface RunReport {
  /** The shape of this object. Raised only when a field changes meaning
   *  or goes away: a field added, as a problem's `page`, keeps it. */
  reportVersion: 1;
  command: string;
  exitCode: number;
  /** For exit code 2: what was wrong with the command line. */
  error?: string;
  files: FileReport[];
  summary: {
    files: number;
    ok: number;
    unchanged: number;
    skipped: number;
    failed: number;
    written: number;
    errors: number;
    warnings: number;
  };
}

/** The name an input is shown by in messages. */
export function shownName(file: string): string {
  return file === '-' ? '<stdin>' : file;
}

/** `file:line:column: severity: message [code]`, leaving out what is not
 *  known. The page of a file of pages and a document path go before the
 *  message. */
export function formatProblem(file: string, p: Problem): string {
  let where = shownName(file);
  if (p.line !== undefined) {
    where += `:${p.line}`;
    if (p.column !== undefined) where += `:${p.column}`;
  }
  const path = `${pageWord(p)}${p.path ? `${p.path}: ` : ''}`;
  const id =
    p.id !== undefined && !p.path ? ` (element ${JSON.stringify(p.id)})` : '';
  return `${where}: ${p.severity}: ${path}${p.message}${id} [${p.code}]`;
}

/** `page <id>: ` for a problem about a page, else nothing. */
function pageWord(p: Problem): string {
  return p.page !== undefined ? `page ${JSON.stringify(p.page)}: ` : '';
}

function escapeData(text: string): string {
  return text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function escapeProperty(text: string): string {
  return escapeData(text).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

/** A GitHub Actions workflow command that marks the problem on the pull
 *  request: `::error file=…,line=…,col=…,title=…::message`. Undefined for
 *  `info`, which would only crowd the page. */
export function formatAnnotation(file: string, p: Problem): string | undefined {
  if (p.severity === 'info') return undefined;
  const props: string[] = [];
  if (file !== '-') props.push(`file=${escapeProperty(file)}`);
  if (p.line !== undefined) props.push(`line=${p.line}`);
  if (p.column !== undefined) props.push(`col=${p.column}`);
  props.push(`title=${escapeProperty(`drawsmith ${p.code}`)}`);
  const path = `${pageWord(p)}${p.path ? `${p.path}: ` : ''}`;
  return `::${p.severity} ${props.join(',')}::${escapeData(`${path}${p.message}`)}`;
}

/** Totals over the files. */
export function summarise(files: FileReport[]): RunReport['summary'] {
  const count = (s: FileStatus): number =>
    files.filter(f => f.status === s).length;
  let errors = 0;
  let warnings = 0;
  for (const f of files)
    for (const p of f.problems) {
      if (p.severity === 'error') errors++;
      else if (p.severity === 'warning') warnings++;
    }
  return {
    files: files.length,
    ok: count('ok'),
    unchanged: count('unchanged'),
    skipped: count('skipped'),
    failed: count('failed'),
    written: files.reduce((n, f) => n + f.outputs.length, 0),
    errors,
    warnings,
  };
}

/** The JSON object `--json` prints, with its keys always in one order. */
export function jsonReport(
  command: string,
  exitCode: number,
  files: FileReport[],
  error?: string
): string {
  const report: RunReport = {
    reportVersion: 1,
    command,
    exitCode,
    ...(error !== undefined ? { error } : {}),
    files: files.map(f => ({
      file: f.file,
      status: f.status,
      outputs: f.outputs,
      problems: f.problems.map(orderProblem),
    })),
    summary: summarise(files),
  };
  return `${JSON.stringify(report, null, 2)}\n`;
}

function orderProblem(p: Problem): Problem {
  return {
    severity: p.severity,
    code: p.code,
    message: p.message,
    ...(p.line !== undefined ? { line: p.line } : {}),
    ...(p.column !== undefined ? { column: p.column } : {}),
    ...(p.path !== undefined ? { path: p.path } : {}),
    ...(p.id !== undefined ? { id: p.id } : {}),
    ...(p.page !== undefined ? { page: p.page } : {}),
  };
}

/** The exit code a run ends with: 1 when any input failed. */
export function exitCodeOf(files: FileReport[]): number {
  return files.some(f => f.status === 'failed') ? 1 : 0;
}
