/* `drawsmith render`: each input laid out once with prepareRender, one file per
   colour mode; a file of pages one file per page and colour mode, or one
   PDF of every page. */

import type { DiagramFile } from '@drawsmith/core/file';
import type {
  PreparedRender,
  RenderResult,
  RenderWarning,
} from '@drawsmith/core/render';
import type { RenderOptions } from '../args';
import {
  type DrawnPage,
  type Encoded,
  type Encoder,
  loadEncoder,
  readFonts,
} from '../encode';
import { commonFolder, type Input, OutputPlan, outputPath } from '../files';
import { readMarks } from '../marks';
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
  theme: import('@drawsmith/core/theme').Theme | undefined;
  marks: Context['options']['marks'];
  prepareRender: typeof import('@drawsmith/core/render').prepareRender;
  writePrepared: typeof import('@drawsmith/core/render').writePrepared;
}

async function renderOne(
  input: Input,
  options: RenderOptions,
  ctx: Context,
  tools: Tools,
  plan: OutputPlan,
  base: string | undefined
): Promise<FileReport> {
  const { prepareRender, writePrepared, theme, marks } = tools;
  const source = await readSource(input, ctx.io, options.from);
  if (!source.ok) return source.report;
  let given: string | Record<string, unknown> = source.text;
  let locate:
    | ((path: string) => { line: number; column: number } | undefined)
    | undefined;
  if (source.kind === 'json' || source.kind === 'drawsmith') {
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
    const pages = await readPages(
      json.value,
      source.kind === 'drawsmith',
      json.locate
    );
    if (pages)
      return renderFile(
        input,
        pages.file,
        pages.problems,
        json.locate,
        options,
        ctx,
        tools,
        plan,
        base
      );
    given = json.value as Record<string, unknown>;
    locate = json.locate;
  }
  if (options.page !== undefined) return failed(input, [onePage(options.page)]);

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
        format: source.kind === 'drawsmith' ? 'json' : source.kind,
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
      for (const w of result.warnings)
        problems.push(warningProblem(w, locate, undefined));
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

    const encoded = await encodeOne(
      result,
      colors,
      options,
      ctx,
      tools,
      problems
    );
    if (!encoded) return failed(input, problems, outputs);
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

/** A warning `renderDiagram` gave as a problem, placed by `locate`. For a
 *  page of a file, `page` names it, and a document path is put under the
 *  page's place in the file, `pages[i].doc`. */
function warningProblem(
  w: RenderWarning,
  locate: Parameters<typeof atPath>[2],
  page: { id: string; at: number } | undefined
): Problem {
  let problem: Problem;
  if (w.from === 'mermaid') problem = mermaidProblem(w);
  else if (w.from === 'document') {
    const path = w.path ?? '';
    const under = page
      ? `pages[${page.at}].doc${path === '' ? '' : `.${path}`}`.replace(
          '.[',
          '['
        )
      : path;
    problem = atPath(
      { severity: 'warning', code: w.code, message: w.message },
      under,
      locate
    );
  } else
    problem = {
      severity: 'warning',
      code: w.code,
      message: w.message,
      ...(w.id !== undefined ? { id: w.id } : {}),
    };
  return onPage(problem, page?.id);
}

/** The problem for `--page` on an input that holds one diagram. */
function onePage(page: string): Problem {
  return {
    severity: 'error',
    code: 'no-page',
    message: `--page ${JSON.stringify(page)} picks a page of a file of pages, and this input holds one diagram.`,
  };
}

/** A drawing, or for PDF a list of pages, encoded in the format asked
 *  for, what the encoder said added to `problems` once however many
 *  colour modes say it. Undefined, with the problem added, when it could
 *  not be made. */
async function encodeOne(
  drawn: Parameters<Encoder>[0],
  colors: string,
  options: RenderOptions,
  ctx: Context,
  { encode, fallbackFonts }: Tools,
  problems: Problem[]
): Promise<Encoded | undefined> {
  let encoded: Encoded;
  try {
    encoded = await encode(drawn, {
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
    return undefined;
  }
  // A font that cannot be read, or a character no font has, is the same
  // in every colour mode, so each is said once.
  for (const w of encoded.warnings)
    if (
      !problems.some(
        p => p.code === w.code && p.message === w.message && p.page === w.page
      )
    )
      problems.push(
        onPage(
          { severity: 'warning', code: w.code, message: w.message },
          w.page
        )
      );
  return encoded;
}

/**
 * A file of pages drawn: each page laid out once, then for each colour
 * mode a file per page (`flow.overview.svg`, the colour mode after the
 * page as for one diagram), or one PDF of every page. `--page` draws one
 * page, written as one diagram is (`flow.svg`); so is a file of one page.
 */
async function renderFile(
  input: Input,
  file: DiagramFile,
  read: Problem[],
  locate: Parameters<typeof atPath>[2],
  options: RenderOptions,
  ctx: Context,
  tools: Tools,
  plan: OutputPlan,
  base: string | undefined
): Promise<FileReport> {
  const { prepareRender, writePrepared, theme, marks } = tools;
  const problems: Problem[] = [...read];
  if (problems.some(p => p.severity === 'error'))
    return failed(input, problems);
  let chosen = file.pages.map((_, i) => i);
  if (options.page !== undefined) {
    const at = pickPage(file.pages, options.page);
    if (at === undefined)
      return failed(input, [...problems, noPage(options.page, file.pages)]);
    chosen = [at];
  }
  const pdf = options.format === 'pdf';
  if (!input.path && chosen.length > 1 && !pdf)
    return failed(input, [...problems, onePageToStdout()]);
  const names = pageFileNames(file.pages);

  const prepared: { at: number; ready: PreparedRender }[] = [];
  for (const at of chosen) {
    const page = file.pages[at] as DiagramFile['pages'][number];
    const ready = await prepareRender(page.doc, {
      format: 'json',
      colors: 'light',
      background: options.background,
      ...(options.title !== undefined ? { title: options.title } : {}),
      ...(theme ? { theme } : {}),
      ...(marks ? { marks } : {}),
      ...(ctx.options.fontSet ? { fontSet: ctx.options.fontSet } : {}),
      ...(options.direction ? { direction: options.direction } : {}),
      ...drawingOf(ctx.options),
    });
    for (const w of ready.warnings)
      problems.push(warningProblem(w, locate, { id: page.id, at }));
    if (ready.status === 'ok') {
      prepared.push({ at, ready });
      continue;
    }
    problems.push(
      onPage(
        ready.status === 'empty'
          ? emptyProblem(ready.reason)
          : {
              severity: 'error',
              code: 'invalid',
              message:
                ready.status === 'error'
                  ? ready.message
                  : `Drawsmith does not draw ${ready.keyword} diagrams yet.`,
            },
        page.id
      )
    );
    return failed(input, problems);
  }

  const outputs: string[] = [];
  let status: FileReport['status'] = 'ok';
  const several = chosen.length > 1;
  for (const colors of options.colors) {
    const write = {
      colors,
      background: options.background,
      ...(options.title !== undefined ? { title: options.title } : {}),
      ...(theme ? { theme } : {}),
      ...(marks ? { marks } : {}),
      ...(ctx.options.fontSet ? { fontSet: ctx.options.fontSet } : {}),
    };
    const drawn: DrawnPage[] = prepared.map(({ at, ready }) => {
      const page = file.pages[at] as DiagramFile['pages'][number];
      return {
        svg: writePrepared(ready, write),
        width: ready.width,
        height: ready.height,
        id: page.id,
        ...(page.name !== undefined ? { name: page.name } : {}),
      };
    });
    const jobs: { stem: string; drawn: Parameters<Encoder>[0] }[] = pdf
      ? [{ stem: input.stem, drawn: several ? drawn : (drawn[0] as DrawnPage) }]
      : drawn.map((d, i) => ({
          stem: several
            ? `${input.stem}.${names[prepared[i]?.at as number]}`
            : input.stem,
          drawn: d,
        }));
    for (const job of jobs) {
      const encoded = await encodeOne(
        job.drawn,
        colors,
        options,
        ctx,
        tools,
        problems
      );
      if (!encoded) return failed(input, problems, outputs);
      const path = input.path
        ? outputPath(
            input,
            renderName(job.stem, colors, options.colors.length, options.format),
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
  }
  return { file: input.shown, status, outputs, problems };
}
