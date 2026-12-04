import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  exitCodeOf,
  type FileReport,
  formatAnnotation,
  formatProblem,
  jsonReport,
} from './report';

describe('formatProblem', () => {
  it('writes file:line:column: severity: message [code]', () => {
    expect(
      formatProblem('docs/a.json', {
        severity: 'error',
        code: 'invalid-shape',
        message: 'Expected a built-in shape.',
        line: 3,
        column: 25,
        path: 'nodes[0].shape',
      })
    ).toBe(
      'docs/a.json:3:25: error: nodes[0].shape: Expected a built-in shape. [invalid-shape]'
    );
  });

  it('leaves out what is not known, and names standard input', () => {
    expect(
      formatProblem('-', {
        severity: 'warning',
        code: 'unsupported-diagram',
        message: 'Not drawn.',
      })
    ).toBe('<stdin>: warning: Not drawn. [unsupported-diagram]');
    expect(
      formatProblem('a.mmd', {
        severity: 'warning',
        code: 'radial-not-a-tree',
        message: 'Drawn as a curve.',
        id: 'link:3',
      })
    ).toBe(
      'a.mmd: warning: Drawn as a curve. (element "link:3") [radial-not-a-tree]'
    );
  });
});

describe('formatAnnotation', () => {
  it('writes a workflow command with escaped properties and message', () => {
    expect(
      formatAnnotation('docs/a,b.json', {
        severity: 'error',
        code: 'invalid-json',
        message: '50% done:\nnot JSON',
        line: 2,
        column: 1,
      })
    ).toBe(
      '::error file=docs/a%2Cb.json,line=2,col=1,title=drawsmith invalid-json::50%25 done:%0Anot JSON'
    );
  });

  it('marks warnings, skips notes, and has no file for standard input', () => {
    expect(
      formatAnnotation('-', { severity: 'warning', code: 'x', message: 'm' })
    ).toBe('::warning title=drawsmith x::m');
    expect(
      formatAnnotation('a', { severity: 'info', code: 'x', message: 'm' })
    ).toBeUndefined();
  });
});

describe('jsonReport and exitCodeOf', () => {
  const files: FileReport[] = [
    {
      file: 'a.mmd',
      status: 'ok',
      outputs: ['a.light.svg', 'a.dark.svg'],
      problems: [
        // Keys out of order on purpose: the report puts them in order.
        { message: 'm', line: 1, severity: 'warning', code: 'c', column: 2 },
      ],
    },
    { file: 'b.mmd', status: 'skipped', outputs: [], problems: [] },
  ];

  it('prints one object with its keys in a fixed order', () => {
    const text = jsonReport('render', 0, files);
    expect(text.endsWith('}\n')).toBe(true);
    const report = JSON.parse(text);
    expect(Object.keys(report)).toEqual([
      'reportVersion',
      'command',
      'exitCode',
      'files',
      'summary',
    ]);
    expect(Object.keys(report.files[0].problems[0])).toEqual([
      'severity',
      'code',
      'message',
      'line',
      'column',
    ]);
    expect(report.summary).toEqual({
      files: 2,
      ok: 1,
      unchanged: 0,
      skipped: 1,
      failed: 0,
      written: 2,
      errors: 0,
      warnings: 1,
    });
    expect(JSON.parse(jsonReport('render', 2, [], 'Bad.'))).toMatchObject({
      exitCode: 2,
      error: 'Bad.',
      files: [],
    });
  });

  it('exits with 1 only when a file failed', () => {
    expect(exitCodeOf(files)).toBe(0);
    expect(
      exitCodeOf([
        ...files,
        { file: 'c', status: 'failed', outputs: [], problems: [] },
      ])
    ).toBe(1);
  });
});

describe("the README's --json samples", () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const samples = [
    ...(readme.split('### `--json`')[1] ?? '').matchAll(/```json\n([^`]*)```/g),
  ].map(m => m[1]);

  it('are what the report prints, keys, order and layout', () => {
    expect(samples).toHaveLength(2);
    expect(samples[0]).toBe(
      jsonReport('check', 1, [
        {
          file: 'docs/flow.drawsmith.json',
          status: 'failed',
          outputs: [],
          problems: [
            {
              severity: 'error',
              code: 'invalid-shape',
              message: 'Expected a built-in shape or custom:<name>.',
              line: 4,
              column: 18,
              path: 'nodes[0].shape',
            },
          ],
        },
      ])
    );
    expect(samples[1]).toBe(
      jsonReport(
        'check',
        2,
        [],
        'Unknown option --bogus. See drawsmith check --help.'
      )
    );
  });
});
