/* `drawsmith convert`: Mermaid to a document with fromMermaid, and a
   document to Mermaid with toMermaid, which writes each host shape as the
   stand-in its definition among the run's `shapes` names. */

import type { ConvertOptions } from '../args';
import { commonFolder, type Input, OutputPlan, outputPath } from '../files';
import type { FileReport, Problem } from '../report';
import {
  atPath,
  emptyProblem,
  failed,
  isEmptyDoc,
  markUnsupported,
  mermaidProblem,
  readJson,
  readSource,
} from '../source';
import type { Context } from './context';
import { writePlanned } from './write';

/** The file name a converted input is written as. */
export function convertName(stem: string, to: 'mermaid' | 'json'): string {
  return to === 'json' ? `${stem}.drawsmith.json` : `${stem}.mmd`;
}

/** A value as JSON text the same way every time: two spaces, the keys in
 *  the order they were made, and a newline at the end. */
export function stableJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export async function convert(
  options: ConvertOptions,
  ctx: Context
): Promise<FileReport[]> {
  const plan = new OutputPlan(ctx.inputs);
  const base = commonFolder(ctx.inputs);
  const reports: FileReport[] = [];
  for (const input of ctx.inputs) {
    const report = await convertOne(input, options, ctx, plan, base);
    ctx.printer.file(report);
    reports.push(report);
  }
  return reports;
}

async function convertOne(
  input: Input,
  options: ConvertOptions,
  ctx: Context,
  plan: OutputPlan,
  base: string | undefined
): Promise<FileReport> {
  const source = await readSource(input, ctx.io);
  if (!source.ok) return source.report;
  const problems: Problem[] = [];
  if (source.kind === (options.to === 'json' ? 'json' : 'mermaid'))
    return failed(input, [
      {
        severity: 'error',
        code: 'same-kind',
        message:
          options.to === 'json'
            ? 'This is a document already; convert --to json reads Mermaid.'
            : 'This is Mermaid already; convert --to mermaid reads documents.',
      },
    ]);

  let text: string;
  if (source.kind === 'mermaid') {
    const { fromMermaid } = await import('@drawsmith/core/mermaid');
    const imported = fromMermaid(source.text);
    problems.push(...imported.warnings.map(mermaidProblem));
    if (imported.status === 'unsupported') {
      markUnsupported(problems, imported.keyword, options.strict);
      return {
        file: input.shown,
        status: options.strict ? 'failed' : 'skipped',
        outputs: [],
        problems,
      };
    }
    if (imported.status === 'empty' || isEmptyDoc(imported.doc)) {
      problems.push(
        emptyProblem(imported.status === 'empty' ? imported.reason : 'empty')
      );
      return failed(input, problems);
    }
    text = stableJson(imported.doc);
  } else {
    const json = readJson(source.text);
    if (!json.ok) return failed(input, [json.problem]);
    const { coerceDoc } = await import('@drawsmith/core');
    const coerced = coerceDoc(json.value);
    for (const n of coerced.notes)
      problems.push(
        atPath(
          {
            severity: n.code === 'invalid-input' ? 'error' : 'warning',
            code: n.code,
            message: n.message,
          },
          n.path,
          json.locate
        )
      );
    if (coerced.notes.some(n => n.code === 'invalid-input'))
      return failed(input, problems);
    const { toMermaid } = await import('@drawsmith/core/mermaid/write');
    const written = toMermaid(
      coerced.doc,
      ctx.options.shapes ? { shapes: ctx.options.shapes } : {}
    );
    for (const w of written.warnings)
      problems.push({
        severity: 'warning',
        code: w.code,
        message: w.message,
        ...(w.id !== undefined ? { id: w.id } : {}),
      });
    text = written.text.endsWith('\n') ? written.text : `${written.text}\n`;
  }

  const path =
    input.path && options.out !== undefined
      ? outputPath(
          input,
          convertName(input.stem, options.to),
          options.out,
          base,
          ctx.io.cwd
        )
      : undefined;
  const outputs: string[] = [];
  const ok = await writePlanned(
    ctx,
    plan,
    input,
    path,
    text,
    outputs,
    problems
  );
  return { file: input.shown, status: ok ? 'ok' : 'failed', outputs, problems };
}
