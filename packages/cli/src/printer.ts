/* Where each kind of message goes. Problems go to standard error. What was
   written goes to standard output, unless a diagram is being written there,
   and then to standard error. `--json` replaces both with one object at
   the end. In a GitHub Actions run, problems are also printed as workflow
   commands so they show on the pull request. */

import type { CliIo } from './files';
import {
  type FileReport,
  formatAnnotation,
  formatProblem,
  summarise,
} from './report';

export interface PrinterOptions {
  quiet: boolean;
  json: boolean;
  verbose: boolean;
  /** A diagram, a document or Mermaid text is being written to standard
   *  output, so nothing else may be. */
  contentOnStdout: boolean;
}

export class Printer {
  private readonly io: CliIo;
  private readonly options: PrinterOptions;

  constructor(io: CliIo, options: PrinterOptions) {
    this.io = io;
    this.options = options;
  }

  private info(text: string): void {
    if (this.options.contentOnStdout) this.io.stderr(text);
    else this.io.stdout(text);
  }

  /** Says what happened to one input, as soon as it is known. */
  file(report: FileReport): void {
    const { json, verbose, quiet } = this.options;
    for (const p of report.problems) {
      if (!json && (p.severity !== 'info' || verbose))
        this.io.stderr(`${formatProblem(report.file, p)}\n`);
      if (this.io.githubActions) {
        const note = formatAnnotation(report.file, p);
        if (note === undefined) continue;
        if (json || this.options.contentOnStdout) this.io.stderr(`${note}\n`);
        else this.io.stdout(`${note}\n`);
      }
    }
    if (json || quiet) return;
    for (const out of report.outputs)
      if (out !== '-') this.info(`wrote ${out}\n`);
  }

  /** One closing line for a person. */
  summary(command: string, files: FileReport[]): void {
    if (this.options.json || this.options.quiet) return;
    const s = summarise(files);
    const parts = [`${s.files} ${s.files === 1 ? 'file' : 'files'}`];
    if (command === 'check') parts.push(`${s.ok} valid`);
    else parts.push(`${s.written} written`);
    if (s.unchanged > 0) parts.push(`${s.unchanged} unchanged`);
    if (s.skipped > 0) parts.push(`${s.skipped} skipped`);
    parts.push(`${s.failed} failed`);
    if (s.warnings > 0)
      parts.push(`${s.warnings} ${s.warnings === 1 ? 'warning' : 'warnings'}`);
    this.info(`${command}: ${parts.join(', ')}.\n`);
  }
}
