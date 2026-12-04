/* `drawsmith render`: each input laid out once with prepareRender, one file per
   colour mode. */

import type { PreparedRender, RenderResult } from '@drawsmith/core/render';
import type { RenderOptions } from '../args';
import { type Encoded, type Encoder, loadEncoder, readFonts } from '../encode';
import { commonFolder, type Input, OutputPlan, outputPath } from '../files';
import { readMarks } from '../marks';
import type { FileReport, Problem } from '../report';
import {
  atPath,
  emptyProblem,
  failed,
  markUnsupported,
  mermaidProblem,
  readJson,
  readSource,
} from '../source';
import { readTheme } from '../theme';
import type { Context } from './context';
import { writePlanned } from './write';

/** The file name for an input drawn in one colour mode: `flow.svg` for a
 *  single one, `flow.light.svg` when there are several. */
export function renderName(
  stem: string,
  colors: string,
  count: number,
  format: 'svg' | 'png' | 'pdf'
): string {
  return count > 1 ? `${stem}.${colors}.${format}` : `${stem}.${format}`;
}

export async function render(
  options: RenderOptions,
  ctx: Context
): Promise<FileReport[]> {
  const encode = await loadEncoder(options.format);
  const fallbackFonts = await readFonts(options.fallbackFonts, ctx.io.cwd);
  const theme =
    (await readTheme(options.theme, ctx.io.cwd)) ?? ctx.options.theme;
  const marks =
    (await readMarks(options.marks, ctx.io.cwd)) ?? ctx.options.marks;
  // Loaded here, not at the top, so commands that draw nothing start fast.
  const { prepareRender, writePrepared } = await import(
    '@drawsmith/core/render'
  );
  const plan = new OutputPlan(ctx.inputs);
  const base = commonFolder(ctx.inputs);
  const reports: FileReport[] = [];
  for (const input of ctx.inputs) {
    const report = await renderOne(
      input,
      options,
      ctx,
      { encode, fallbackFonts, prepareRender, writePrepared, theme, marks },
      plan,
      base
    );
    ctx.printer.file(report);
    reports.push(report);
  }
  return reports;
}

/** The drawing options a host gave `run`, but the theme and the marks,
 *  which the writing takes, and the rules, which only `check` runs. */
function drawingOf(
  options: Context['options']
): Omit<Context['options'], 'theme' | 'marks' | 'rules'> {
  const { theme: _theme, marks: _marks, rules: _rules, ...drawing } = options;
  return drawing;
}

interface Tools {
  encode: Encoder;
  fallbackFonts: (string | Uint8Array)[];
  theme: import('@drawsmith/core/svg').Theme | undefined;
  marks: Context['options']['marks'];
  prepareRender: typeof import('@drawsmith/core/render').prepareRender;
  writePrepared: typeof import('@drawsmith/core/render').writePrepared;
}

async function renderOne(
  input: Input,
  options: RenderOptions,
  ctx: Context,
  { encode, fallbackFonts, prepareRender, writePrepared, theme, marks }: Tools,
  plan: OutputPlan,
  base: string | undefined
): Promise<FileReport> {
  const source = await readSource(input, ctx.io);
  if (!source.ok) return source.report;
  let given: string | Record<string, unknown> = source.text;
  let locate:
    | ((path: string) => { line: number; column: number } | undefined)
    | undefined;
  if (source.kind === 'json') {
    const json = readJson(source.text);
    if (!json.ok) return failed(input, [json.problem]);
    if (
      json.value === null ||
      typeof json.value !== 'object' ||
      Array.isArray(json.value)
    )
      return failed(input, [
        {
          severity: 'error',
          code: 'not-a-document',
          message:
            'A Drawsmith document is a JSON object; this file holds something else.',
        },
      ]);
    given = json.value as Record<string, unknown>;
    locate = json.locate;
  }

  const problems: Problem[] = [];
  const outputs: string[] = [];
  let status: FileReport['status'] = 'ok';
  // Laying out is the slow part: it is done once and written per colour
  // mode.
  let prepared: PreparedRender | undefined;
  for (const [index, colors] of options.colors.entries()) {
    const write = {
      colors,
      background: options.background,
      ...(options.title !== undefined ? { title: options.title } : {}),
      ...(theme ? { theme } : {}),
      ...(marks ? { marks } : {}),
      ...(ctx.options.fontSet ? { fontSet: ctx.options.fontSet } : {}),
    };
    let result: RenderResult;
    if (prepared) {
      const { scene: _scene, geometry: _geometry, ...rest } = prepared;
      result = { ...rest, svg: writePrepared(prepared, write) };
    } else {
      const first = await prepareRender(given, {
        format: source.kind,
        ...write,
        ...(options.direction ? { direction: options.direction } : {}),
        ...drawingOf(ctx.options),
      });
      if (first.status === 'ok') {
        prepared = first;
        const { scene: _scene, geometry: _geometry, ...rest } = first;
        result = { ...rest, svg: writePrepared(first, write) };
      } else result = first;
    }
    // Every colour mode reads the same input, so its warnings are said once.
    if (index === 0)
      for (const w of result.warnings) {
        if (w.from === 'mermaid') problems.push(mermaidProblem(w));
        else if (w.from === 'document')
          problems.push(
            atPath(
              { severity: 'warning', code: w.code, message: w.message },
              w.path ?? '',
              locate
            )
          );
        else
          problems.push({
            severity: 'warning',
            code: w.code,
            message: w.message,
            ...(w.id !== undefined ? { id: w.id } : {}),
          });
      }
    if (result.status === 'unsupported') {
      markUnsupported(problems, result.keyword, options.strict);
      return {
        file: input.shown,
        status: options.strict ? 'failed' : 'skipped',
        outputs: [],
        problems,
      };
    }
    if (result.status === 'empty') {
      problems.push(emptyProblem(result.reason));
      return failed(input, problems);
    }
    if (result.status === 'error') {
      problems.push({
        severity: 'error',
        code: 'invalid',
        message: result.message,
      });
      return failed(input, problems);
    }

    let encoded: Encoded;
    try {
      encoded = await encode(result, {
        format: options.format,
        scale: options.scale ?? 1,
        ...(options.paper !== undefined ? { paper: options.paper } : {}),
        colors: colors === 'dark' ? 'dark' : 'light',
        fallbackFonts,
        ...(ctx.options.fontSet ? { fontSet: ctx.options.fontSet } : {}),
      });
    } catch (error) {
      problems.push({
        severity: 'error',
        code: 'encode-failed',
        message: `The ${options.format.toUpperCase()} could not be made: ${error instanceof Error ? error.message : String(error)}`,
      });
      return failed(input, problems, outputs);
    }
    // A font that cannot be read, or a character no font has, is the same
    // in every colour mode, so each is said once.
    for (const w of encoded.warnings)
      if (!problems.some(p => p.code === w.code && p.message === w.message))
        problems.push({
          severity: 'warning',
          code: w.code,
          message: w.message,
        });
    const path = input.path
      ? outputPath(
          input,
          renderName(input.stem, colors, options.colors.length, options.format),
          options.out,
          base,
          ctx.io.cwd
        )
      : undefined;
    if (
      !(await writePlanned(
        ctx,
        plan,
        input,
        path,
        encoded.bytes,
        outputs,
        problems
      ))
    )
      status = 'failed';
  }
  return { file: input.shown, status, outputs, problems };
}
