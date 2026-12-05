/* `drawsmith convert`: Mermaid to a document with fromMermaid, a draw.io
   file to a document with fromDrawio, PlantUML to a document with
   fromPlantUML, a document (or a draw.io file or PlantUML, through the
   document) to Mermaid with toMermaid, which writes each host
   shape as the stand-in its definition among the run's `shapes` names,
   and Mermaid, PlantUML or a document to a draw.io file with toDrawio,
   laid out as `render` lays it out. */

import type { DiagramDoc } from '@drawsmith/core';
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
  readAnySource,
  readJson,
} from '../source';
import type { Context } from './context';
import { writePlanned } from './write';

/** The file name a converted input is written as. */
export function convertName(
  stem: string,
  to: 'mermaid' | 'json' | 'drawio'
): string {
  return to === 'json'
    ? `${stem}.drawsmith.json`
    : to === 'drawio'
      ? `${stem}.drawio`
      : `${stem}.mmd`;
}

/** The message for an input that is already what `--to` writes. */
const SAME_KIND: Record<ConvertOptions['to'], string> = {
  json:
    'This is a document already. convert --to json reads Mermaid, PlantUML ' +
    'and draw.io files, and --to mermaid or --to drawio writes a document.',
  mermaid:
    'This is Mermaid already. convert --to mermaid reads documents, ' +
    'PlantUML and draw.io files, and --to json or --to drawio writes Mermaid ' +
    'as another format.',
  drawio:
    'This is a draw.io file already. convert --to drawio reads Mermaid, ' +
    'PlantUML and documents, and --to json or --to mermaid writes a draw.io ' +
    'file as another format.',
};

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
  const source = await readAnySource(input, ctx.io, options.from);
  if (!source.ok) return source.report;
  const problems: Problem[] = [];
  if (source.kind === (options.to === 'json' ? 'json' : options.to))
    return failed(input, [
      { severity: 'error', code: 'same-kind', message: SAME_KIND[options.to] },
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
    text =
      options.to === 'drawio'
        ? await drawioText(imported.doc, ctx, problems)
        : stableJson(imported.doc);
  } else if (source.kind === 'plantuml') {
    const read = await plantumlDoc(source.text, input, options, problems);
    if (!read.ok) return read.report;
    text =
      options.to === 'json'
        ? stableJson(read.doc)
        : options.to === 'drawio'
          ? await drawioText(read.doc, ctx, problems)
          : await mermaidText(read.doc, options, ctx, problems);
  } else if (source.kind === 'drawio') {
    const { fromDrawio } = await import('@drawsmith/core/drawio');
    const imported = await fromDrawio(source.text);
    problems.push(...imported.warnings.map(drawioProblem));
    if (imported.status === 'unsupported') {
      problems.push({
        severity: 'error',
        code: 'not-drawio',
        message: `This XML is not a draw.io diagram: its first element is <${imported.root}>.`,
      });
      return failed(input, problems);
    }
    if (imported.status === 'empty' || isEmptyDoc(imported.doc)) {
      problems.push(
        imported.status === 'empty' && imported.reason === 'not-drawio'
          ? {
              severity: 'error',
              code: 'not-drawio',
              message: 'No draw.io diagram was found in this file.',
            }
          : emptyProblem('empty')
      );
      return failed(input, problems);
    }
    text =
      options.to === 'json'
        ? stableJson(imported.doc)
        : await mermaidText(imported.doc, options, ctx, problems);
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
    text =
      options.to === 'drawio'
        ? await drawioText(coerced.doc, ctx, problems)
        : await mermaidText(coerced.doc, options, ctx, problems);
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

/** A document as Mermaid text, what Mermaid cannot hold added to
 *  `problems`. */
async function mermaidText(
  doc: DiagramDoc,
  options: ConvertOptions,
  ctx: Context,
  problems: Problem[]
): Promise<string> {
  const { toMermaid } = await import('@drawsmith/core/mermaid/write');
  // The kinds' shapes are written as their stand-ins too.
  const shapes = ctx.options.kinds
    ? (await import('@drawsmith/core')).shapesWithKinds(
        ctx.options.shapes,
        ctx.options.kinds
      )
    : ctx.options.shapes;
  const written = toMermaid(doc, {
    ...(options.type ? { type: options.type } : {}),
    ...(shapes ? { shapes } : {}),
  });
  for (const w of written.warnings)
    problems.push({
      severity: 'warning',
      code: w.code,
      message: w.message,
      ...(w.id !== undefined ? { id: w.id } : {}),
    });
  return written.text.endsWith('\n') ? written.text : `${written.text}\n`;
}

/** A document as a draw.io file, laid out with the run's drawing
 *  options, what the file cannot hold added to `problems`. */
async function drawioText(
  doc: DiagramDoc,
  ctx: Context,
  problems: Problem[]
): Promise<string> {
  const { toDrawio } = await import('@drawsmith/core/drawio/write');
  const { rules: _rules, marks: _marks, ...drawing } = ctx.options;
  const written = await toDrawio(doc, drawing);
  for (const w of written.warnings)
    problems.push({
      severity: w.code === 'internal-error' ? 'error' : 'warning',
      code: w.code,
      message: w.message,
      ...(w.id !== undefined ? { id: w.id } : {}),
    });
  return written.text;
}

/** A draw.io reader's warning as a problem, with the cell it is about. */
function drawioProblem(w: {
  code: string;
  message: string;
  severity: 'warning' | 'info';
  id?: string;
}): Problem {
  return {
    severity: w.severity,
    code: w.code,
    message: w.message,
    ...(w.id !== undefined ? { id: w.id } : {}),
  };
}

/** PlantUML read into a document, its warnings added to `problems`, or
 *  the report that says why there is none. */
async function plantumlDoc(
  text: string,
  input: Input,
  options: ConvertOptions,
  problems: Problem[]
): Promise<{ ok: true; doc: DiagramDoc } | { ok: false; report: FileReport }> {
  const { fromPlantUML } = await import('@drawsmith/core/plantuml');
  const imported = fromPlantUML(text);
  problems.push(...imported.warnings.map(mermaidProblem));
  if (imported.status === 'unsupported') {
    const at = problems.findIndex(p => p.code === 'unsupported-diagram');
    if (at >= 0) problems.splice(at, 1);
    problems.push({
      severity: options.strict ? 'error' : 'warning',
      code: 'unsupported-diagram',
      message: `Drawsmith does not read PlantUML ${imported.type} diagrams${options.strict ? '.' : ', so this file was skipped.'}`,
    });
    return {
      ok: false,
      report: {
        file: input.shown,
        status: options.strict ? 'failed' : 'skipped',
        outputs: [],
        problems,
      },
    };
  }
  if (imported.status === 'empty' || isEmptyDoc(imported.doc)) {
    problems.push(
      imported.status === 'empty' && imported.reason === 'not-plantuml'
        ? {
            severity: 'error',
            code: 'not-plantuml',
            message:
              'No PlantUML diagram (an @startuml line) was found in this file.',
          }
        : emptyProblem('empty')
    );
    return { ok: false, report: failed(input, problems) };
  }
  return { ok: true, doc: imported.doc };
}
