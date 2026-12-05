/* `drawsmith check`: documents validated strictly with validateDoc, Mermaid
   read with fromMermaid, and every document read run through the host's
   own rules when `run` was given some. Nothing is drawn and nothing is
   written. */

import type { DiagramDoc } from '@drawsmith/core';
import type { CheckOptions } from '../args';
import type { Input } from '../files';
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

export async function check(
  options: CheckOptions,
  ctx: Context
): Promise<FileReport[]> {
  const reports: FileReport[] = [];
  for (const input of ctx.inputs) {
    const report = await checkOne(input, options, ctx);
    ctx.printer.file(report);
    reports.push(report);
  }
  return reports;
}

async function checkOne(
  input: Input,
  options: CheckOptions,
  ctx: Context
): Promise<FileReport> {
  const source = await readSource(input, ctx.io);
  if (!source.ok) return source.report;
  const problems: Problem[] = [];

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
    const found = await ruleProblems(imported.doc, ctx, undefined);
    problems.push(...found);
    return found.length
      ? failed(input, problems)
      : { file: input.shown, status: 'ok', outputs: [], problems };
  }

  const json = readJson(source.text);
  if (!json.ok) return failed(input, [json.problem]);
  const { validateDoc } = await import('@drawsmith/core/validate');
  const result = validateDoc(json.value);
  if (result.ok) {
    // Valid, but render would have nothing to draw: said here too, so a
    // file that passes check also renders.
    if (isEmptyDoc(result.doc)) return failed(input, [emptyProblem('empty')]);
    const found = await ruleProblems(result.doc, ctx, json.locate);
    problems.push(...found);
    return found.length
      ? failed(input, problems)
      : { file: input.shown, status: 'ok', outputs: [], problems };
  }
  for (const issue of result.issues)
    problems.push(
      atPath(
        { severity: 'error', code: issue.code, message: issue.message },
        issue.path,
        json.locate
      )
    );
  return failed(input, problems);
}

/** What the host's rules and its kinds' rules find in a document, as
 *  errors placed where each finding's path is, the rule named after the
 *  message. None without rules, and the engine's rules code is loaded
 *  only with some. */
async function ruleProblems(
  doc: DiagramDoc,
  ctx: Context,
  locate: Parameters<typeof atPath>[2]
): Promise<Problem[]> {
  const rules = ctx.options.rules ?? [];
  const kinds = ctx.options.kinds;
  if (!rules.length && !kinds?.some(k => k.rules)) return [];
  const { runRules } = await import('@drawsmith/core');
  return runRules(doc, rules, kinds ? { kinds } : {}).map(f =>
    atPath(
      {
        severity: 'error',
        code: f.code,
        message: `${f.message} (${f.rule})`,
      },
      f.path,
      locate
    )
  );
}
