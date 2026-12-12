import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { prepareRender } from '@drawsmith/core/render';
import { labelCenter } from '@drawsmith/core/routing/edit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CliIo } from './files';
import { run } from './index';

/* `render` draws a label set by hand where every drawer puts it: at the
   point the one rule gives on the line layout drew. */

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 320, y: 160 },
    { id: 'c', label: 'C', x: 0, y: 300 },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      label: 'set',
      labelAt: 0.3,
      labelOffset: 12,
    },
    {
      id: 'bc',
      from: 'b',
      to: 'c',
      label: 'curved',
      routing: 'curved',
      labelAt: 0.6,
      labelOffset: -8,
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

/** The centre of each edge's label backing in what `renderSvg` wrote. */
function labelsOfSvg(svg: string): Map<string, Point> {
  const out = new Map<string, Point>();
  const re =
    /<g data-drawsmith-part="edge-label"[^>]*data-drawsmith-id="([^"]+)"[^>]*>\s*<path d="M(-?[\d.]+),(-?[\d.]+) H(-?[\d.]+)[^V]*V(-?[\d.]+)[^V]*V(-?[\d.]+)/g;
  for (const m of svg.matchAll(re))
    out.set(m[1] as string, {
      x: (Number(m[2]) + Number(m[4])) / 2,
      y: (Number(m[5]) + Number(m[6])) / 2,
    });
  return out;
}

describe('render with labels set by hand', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drawsmith-labels-'));
    writeFileSync(join(dir, 'labels.json'), JSON.stringify(DOC));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('draws each label at its place', async () => {
    expect(
      await run(['render', 'labels.json', '--out', 'out'], world(dir))
    ).toBe(0);
    const svg = readFileSync(join(dir, 'out', 'labels.svg'), 'utf8');
    const laid = await prepareRender(DOC);
    if (laid.status !== 'ok') throw new Error(laid.status);
    const drawn = labelsOfSvg(svg);
    for (const e of DOC.edges) {
      const path = laid.geometry.edges.find(p => p.id === e.id);
      if (!path?.label || e.labelAt === undefined) throw new Error(e.id);
      const want = labelCenter(
        path.points,
        e.routing ?? 'orthogonal',
        { at: e.labelAt, offset: e.labelOffset ?? 0 },
        { w: path.label.w, h: path.label.h },
        laid.geometry.nodes
      );
      const got = drawn.get(e.id);
      expect(got, e.id).toBeDefined();
      expect(Math.abs((got as Point).x - want.x), e.id).toBeLessThan(0.05);
      expect(Math.abs((got as Point).y - want.y), e.id).toBeLessThan(0.05);
    }
  });
});
