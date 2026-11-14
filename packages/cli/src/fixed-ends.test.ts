import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type DiagramDoc, type Point, shapeRegistry } from '@drawsmith/core';
import { prepareRender } from '@drawsmith/core/render';
import { fixedEnd } from '@drawsmith/core/routing/edit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CliIo } from './files';
import { run } from './index';

/* `render` draws a fixed end where every drawer puts it: at the point the
   one rule gives, at the box layout gave its node. */

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', shape: 'cylinder', x: 280, y: 180 },
    { id: 'c', label: 'C', shape: 'circle', x: -40, y: 240, w: 80, h: 80 },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      fromAt: 0.7,
      toPort: 'top',
      toAt: 0.15,
      toHead: 'none',
    },
    {
      id: 'ac',
      from: 'a',
      to: 'c',
      fromPort: 'bottom',
      fromAt: 0,
      toPort: 'right',
      toAt: 0.95,
      toHead: 'none',
    },
  ],
};

function world(dir: string): CliIo {
  return {
    cwd: dir,
    githubActions: false,
    windows: false,
    readStdin: async () => '',
    stdout: () => {},
    stderr: () => {},
  };
}

describe('render with fixed ends', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-fixed-'));
    writeFileSync(join(dir, 'fixed.json'), JSON.stringify(DOC));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('ends each line at its point', async () => {
    expect(
      await run(['render', 'fixed.json', '--out', 'out'], world(dir))
    ).toBe(0);
    const svg = readFileSync(join(dir, 'out', 'fixed.svg'), 'utf8');
    const laid = await prepareRender(DOC);
    if (laid.status !== 'ok') throw new Error(laid.status);
    const shapes = shapeRegistry();
    for (const e of DOC.edges) {
      const want = (['from', 'to'] as const).map(end => {
        const id = end === 'from' ? e.from : e.to;
        const box = laid.geometry.nodes.find(n => n.id === id);
        const p =
          box &&
          fixedEnd(
            shapes,
            DOC.nodes.find(n => n.id === id),
            box,
            end === 'from' ? e.fromPort : e.toPort,
            end === 'from' ? e.fromAt : e.toAt
          );
        if (!p) throw new Error(`no point for ${id}`);
        return {
          x: Math.round(p.x * 100) / 100,
          y: Math.round(p.y * 100) / 100,
        };
      });
      const m = new RegExp(
        `data-drawsmith-id="${e.id}"><path d="([^"]+)"`
      ).exec(svg);
      const pairs = [...(m?.[1] ?? '').matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(
        (q): Point => ({ x: Number(q[1]), y: Number(q[2]) })
      );
      expect([pairs[0], pairs.at(-1)], e.id).toEqual(want);
    }
  });
});
