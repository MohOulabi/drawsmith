import { describe, expect, it } from 'vitest';

import { here } from '../schema/test-files';
import { corpusGeometry } from './test-determinism';

/* The same input gives the same geometry byte for byte: twice in this
   runtime (Node, under vitest), and once more in Bun, which runs ELK on a
   different JavaScript engine. */

interface ChildProcess {
  spawnSync(
    command: string,
    args: string[],
    options: { encoding: 'utf8'; maxBuffer: number }
  ): { status: number | null; stdout: string; stderr: string; error?: Error };
}

const CHILD: string = 'node:child_process';
const child = (await import(CHILD)) as ChildProcess;

function inBun(): { out?: string; error?: string } {
  const helper = here('../layout/test-determinism.ts');
  const script = `const m = await import(${JSON.stringify(helper)}); process.stdout.write(await m.corpusGeometry());`;
  const run = child.spawnSync('bun', ['-e', script], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (run.error) return { error: run.error.message };
  if (run.status !== 0) return { error: run.stderr };
  return { out: run.stdout };
}

describe('determinism', () => {
  it('gives the same geometry on every run', async () => {
    expect(await corpusGeometry()).toBe(await corpusGeometry());
  }, 120_000);

  it('gives the same geometry in Bun as here', async () => {
    const here = await corpusGeometry();
    const bun = inBun();
    expect(bun.error).toBeUndefined();
    const a = here.split('\n');
    const b = (bun.out ?? '').split('\n');
    expect(b.length).toBe(a.length);
    for (let i = 0; i < a.length; i++) expect(b[i]).toBe(a[i]);
  }, 120_000);
});
