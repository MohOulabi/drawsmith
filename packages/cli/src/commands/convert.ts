/* `drawsmith convert`: Mermaid to a document with fromMermaid, a draw.io
   file to a document with fromDrawio, PlantUML to a document with
   fromPlantUML, a document (or a draw.io file or PlantUML, through the
   document) to Mermaid with toMermaid, which writes each host
   shape as the stand-in its definition among the run's `shapes` names,
   and Mermaid, PlantUML or a document to a draw.io file with toDrawio,
   laid out as `render` lays it out. A draw.io file of several pages is
   read whole into a file of pages with fromDrawioFile; a file of pages is
   written to draw.io whole, and to Mermaid a text a page; `--page` picks
   one page of either, which is then converted as one diagram is. */

import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramFile } from '@drawsmith/core/file';
import type { ConvertOptions } from '../args';
import { commonFolder, type Input, OutputPlan, outputPath } from '../files';
import {
  noPage,
  onePageToStdout,
  onPage,
  pageFileNames,
  pickPage,
  readPages,
} from '../pages';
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

/** The file name a converted input is written as: a file of pages,
 *  written as JSON, is `flow.drawsmith`. */
export function convertName(
  stem: string,
  to: 'mermaid' | 'json' | 'drawio',
  pages = false
): string {
  return to === 'json'
    ? pages
      ? `${stem}.drawsmith`
      : `${stem}.drawsmith.json`
    : to === 'drawio'
      ? `${stem}.drawio`
      : `${stem}.mmd`;
}

/** The message for a file of pages given to `--to json` with no page
 *  picked. */
const SAME_FILE =
  'This is a file of pages already. convert --to json writes one page of ' +
  'it as a document with --page, and --to mermaid or --to drawio writes ' +
  'its pages.';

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
  const picking = options.page !== undefined && options.to === 'json';
  if (source.kind === (options.to === 'json' ? 'json' : options.to) && !picking)
    return failed(input, [
      { severity: 'error', code: 'same-kind', message: SAME_KIND[options.to] },
    ]);
  if (source.kind === 'drawsmith' && options.to === 'json' && !picking)
    return failed(input, [
      { severity: 'error', code: 'same-kind', message: SAME_FILE },
    ]);
  if (
    options.page !== undefined &&
    source.kind !== 'json' &&
    source.kind !== 'drawsmith' &&
    source.kind !== 'drawio'
  )
    return failed(input, [onePage(options.page)]);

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
    const { fromDrawio, fromDrawioFile } = await import(
      '@drawsmith/core/drawio'
    );
    let page: number | undefined;
    if (options.page !== undefined) {
      const whole = await fromDrawioFile(source.text);
      if (whole.status === 'ok') {
        page = pickPage(whole.file.pages, options.page);
        if (page === undefined)
          return failed(input, [noPage(options.page, whole.file.pages)]);
      }
    }
    const imported = await fromDrawio(
      source.text,
      page !== undefined ? { page } : {}
    );
    // A file of several pages is read whole, unless --page picked one.
    if (
      imported.status === 'ok' &&
      page === undefined &&
      imported.pages.length > 1
    ) {
      const whole = await fromDrawioFile(source.text);
      if (whole.status === 'ok')
        return convertFile(
          input,
          whole.file,
          whole.warnings.map(w => onPage(drawioProblem(w), w.pageId)),
          options,
          ctx,
          plan,
          base
        );
    }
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
    const pages = await readPages(
      json.value,
      source.kind === 'drawsmith',
      json.locate
    );
    if (pages) {
      if (pages.problems.some(p => p.severity === 'error'))
        return failed(input, pages.problems);
      return convertFile(
        input,
        pages.file,
        pages.problems,
        options,
        ctx,
        plan,
        base
      );
    }
    if (options.page !== undefined)
      return failed(input, [onePage(options.page)]);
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
  doc: DiagramDoc | DiagramFile,
  ctx: Context,
  problems: Problem[]
): Promise<string> {
  const { toDrawio } = await import('@drawsmith/core/drawio/write');
  const { rules: _rules, marks: _marks, ...drawing } = ctx.options;
  const written = await toDrawio(doc, drawing);
  for (const w of written.warnings)
    problems.push(
      onPage(
        {
          severity: w.code === 'internal-error' ? 'error' : 'warning',
          code: w.code,
          message: w.message,
          ...(w.id !== undefined ? { id: w.id } : {}),
        },
        w.page
      )
    );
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

/** The problem for `--page` on an input that holds one diagram. */
function onePage(page: string): Problem {
  return {
    severity: 'error',
    code: 'no-page',
    message: `--page ${JSON.stringify(page)} picks a page of a file of pages or a draw.io file, and this input holds one diagram.`,
  };
}

/**
 * A file of pages converted: with `--page`, that page as one diagram is
 * (`--to json` writing its document); else `--to json` the file
 * (`flow.drawsmith`, from a draw.io file of several pages), `--to drawio`
 * every page in one draw.io file, and `--to mermaid` a text a page
 * (`flow.overview.mmd`), or one text for a file of one page.
 */
async function convertFile(
  input: Input,
  file: DiagramFile,
  read: Problem[],
  options: ConvertOptions,
  ctx: Context,
  plan: OutputPlan,
  base: string | undefined
): Promise<FileReport> {
  const problems = [...read];
  const where = (name: string): string | undefined =>
    input.path && options.out !== undefined
      ? outputPath(input, name, options.out, base, ctx.io.cwd)
      : undefined;
  const outputs: string[] = [];
  const write = async (name: string, text: string): Promise<FileReport> => {
    const ok = await writePlanned(
      ctx,
      plan,
      input,
      where(name),
      text,
      outputs,
      problems
    );
    return {
      file: input.shown,
      status: ok ? 'ok' : 'failed',
      outputs,
      problems,
    };
  };
  const stem = input.stem;
  if (options.page !== undefined) {
    const at = pickPage(file.pages, options.page);
    if (at === undefined)
      return failed(input, [...problems, noPage(options.page, file.pages)]);
    const page = file.pages[at] as DiagramFile['pages'][number];
    const mark = problems.length;
    const text =
      options.to === 'json'
        ? stableJson(page.doc)
        : options.to === 'drawio'
          ? await drawioText(page.doc, ctx, problems)
          : await mermaidText(page.doc, options, ctx, problems);
    for (let i = mark; i < problems.length; i++)
      problems[i] = onPage(problems[i] as Problem, page.id);
    return write(convertName(stem, options.to), text);
  }
  if (options.to === 'json')
    return write(convertName(stem, 'json', true), stableJson(file));
  if (options.to === 'drawio')
    return write(
      convertName(stem, 'drawio'),
      await drawioText(file, ctx, problems)
    );
  const several = file.pages.length > 1;
  if (several && where('') === undefined)
    return failed(input, [...problems, onePageToStdout()]);
  const names = pageFileNames(file.pages);
  let report: FileReport | undefined;
  for (const [i, page] of file.pages.entries()) {
    const mark = problems.length;
    const text = await mermaidText(page.doc, options, ctx, problems);
    for (let k = mark; k < problems.length; k++)
      problems[k] = onPage(problems[k] as Problem, page.id);
    report = await write(
      convertName(several ? `${stem}.${names[i]}` : stem, 'mermaid'),
      text
    );
  }
  const done = report as FileReport;
  return outputs.length === file.pages.length
    ? done
    : { ...done, status: 'failed' };
}
