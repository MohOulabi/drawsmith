import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CliIo } from './files';
import { run } from './index';

// A field read but not drawn, as the first such field will be listed.
vi.mock('../../core/src/svg/measure/not-drawn', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  NOT_DRAWN: { doc: [], node: ['link'], edge: [], group: [] },
}));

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
    stderr: () => {},
    out: () => out,
  };
}

describe('the command line on a field it does not draw', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-not-drawn-'));
    writeFileSync(
      join(dir, 'linked.json'),
      '{\n  "version": 1,\n  "nodes": [{ "id": "a", "label": "A", "link": "/docs" }],\n  "edges": []\n}\n'
    );
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('lists it among the problems of render and layout', async () => {
    for (const command of ['render', 'layout']) {
      const io = world(dir);
      const code = await run(
        [command, 'linked.json', '--out', join(dir, 'out'), '--json'],
        io
      );
      expect(code).toBe(0);
      expect(JSON.parse(io.out()).files[0].problems).toEqual([
        expect.objectContaining({
          severity: 'warning',
          code: 'not-drawn',
          id: 'a',
        }),
      ]);
    }
  });
});
