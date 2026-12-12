import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CliIo } from './files';
import { run } from './index';

function world(dir: string): CliIo & { out: () => string } {
  let out = '';
  return {
    cwd: dir,
    githubActions: false,
    windows: false,
    readStdin: async () => '',
    stdout: chunk => {
      out +=
        typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
    },
    stderr: chunk => {
      out += String(chunk);
    },
    out: () => out,
  };
}

/* Two lanes one under the other, a step in each with no place yet, as
   a model writes them. */
const LANES = `${JSON.stringify(
  {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', group: 'one' },
      { id: 'b', label: 'B', group: 'two' },
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b' }],
    groups: [
      { id: 'one', label: 'One', x: 0, y: 0, w: 600, h: 150 },
      { id: 'two', label: 'Two', x: 0, y: 150, w: 600, h: 150 },
    ],
  },
  null,
  2
)}\n`;

describe('layout on a diagram with swimlanes', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-lanes-'));
    writeFileSync(join(dir, 'lanes.json'), LANES);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('leaves it exactly as it was and says why', async () => {
    const io = world(dir);
    const code = await run(['layout', 'lanes.json', '--write', '--json'], io);
    expect(code).toBe(0);
    const report = JSON.parse(io.out()).files[0];
    expect(report.status).toBe('unchanged');
    expect(report.problems).toEqual([
      expect.objectContaining({ severity: 'info', code: 'lanes-kept' }),
    ]);
    expect(readFileSync(join(dir, 'lanes.json'), 'utf8')).toBe(LANES);
  });
});
