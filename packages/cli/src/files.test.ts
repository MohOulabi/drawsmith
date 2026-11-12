import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertName } from './commands/convert';
import { renderName } from './commands/render';
import {
  commonFolder,
  type Input,
  kindOf,
  OutputPlan,
  outputPath,
  shownPath,
  stemOf,
} from './files';

const CWD = resolve('/work/repo');

function input(path: string): Input {
  const abs = resolve(CWD, path);
  const kind = kindOf(abs);
  return {
    shown: shownPath(abs, CWD),
    path: abs,
    ...(kind ? { kind } : {}),
    stem: stemOf(abs),
  };
}

describe('names', () => {
  it('reads the kind and the stem from the name', () => {
    expect(kindOf('a.mmd')).toBe('mermaid');
    expect(kindOf('a.MERMAID')).toBe('mermaid');
    expect(kindOf('a.drawsmith.json')).toBe('json');
    expect(kindOf('a.json')).toBe('json');
    expect(kindOf('a.md')).toBeUndefined();
    expect(stemOf('docs/flow.drawsmith.json')).toBe('flow');
    expect(stemOf('flow.json')).toBe('flow');
    expect(stemOf('flow.v2.mmd')).toBe('flow.v2');
    expect(stemOf('.mmd')).toBe('.mmd');
  });

  it('names what each command writes', () => {
    expect(renderName('flow', 'light', 1, 'svg')).toBe('flow.svg');
    expect(renderName('flow', 'light', 2, 'svg')).toBe('flow.light.svg');
    expect(renderName('flow', 'dark', 2, 'png')).toBe('flow.dark.png');
    expect(convertName('flow', 'json')).toBe('flow.drawsmith.json');
    expect(convertName('flow', 'mermaid')).toBe('flow.mmd');
  });

  it('shows paths relative to the working folder with forward slashes', () => {
    expect(shownPath(join(CWD, 'docs', 'a.mmd'), CWD)).toBe('docs/a.mmd');
    expect(shownPath(resolve(CWD, '../x.mmd'), CWD)).toBe('../x.mmd');
  });
});

describe('outputPath', () => {
  const inputs = [input('docs/a.mmd'), input('docs/deep/b.mmd')];
  const base = commonFolder(inputs);

  it('writes beside each input by default', () => {
    expect(
      shownPath(
        outputPath(inputs[1] as Input, 'b.svg', undefined, base, CWD),
        CWD
      )
    ).toBe('docs/deep/b.svg');
  });

  it('keeps folders below the one all inputs share under --out', () => {
    expect(base).toBe(resolve(CWD, 'docs'));
    expect(
      shownPath(outputPath(inputs[0] as Input, 'a.svg', 'img', base, CWD), CWD)
    ).toBe('img/a.svg');
    expect(
      shownPath(outputPath(inputs[1] as Input, 'b.svg', 'img', base, CWD), CWD)
    ).toBe('img/deep/b.svg');
  });

  it('writes standard input to the working folder', () => {
    expect(
      outputPath({ shown: '-', stem: 'stdin' }, 'stdin.svg', 'img', base, CWD)
    ).toBe(join(CWD, 'stdin.svg'));
  });
});

describe('OutputPlan', () => {
  it('refuses to write over an input or twice to one file', () => {
    const a = input('docs/a.mmd');
    const b = input('docs/A.json');
    const plan = new OutputPlan([a, b]);
    expect(plan.claim(resolve(CWD, 'img/a.svg'), a, CWD)).toBeUndefined();
    expect(plan.claim(resolve(CWD, 'img/A.svg'), b, CWD)).toEqual({
      code: 'output-clash',
      message: 'Not written: img/A.svg is already written for docs/a.mmd.',
    });
    expect(plan.claim(resolve(CWD, 'docs/a.mmd'), b, CWD)).toEqual({
      code: 'overwrites-input',
      message: 'Not written: docs/a.mmd is one of the inputs.',
    });
  });
});
