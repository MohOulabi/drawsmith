/*
 * Corpus fixtures for the router's tests; nothing in the module's entry
 * imports this. The fixtures are corpus diagrams laid out by the real
 * layout chain and written as JSON Lines by scripts/router/fixtures.ts
 * (the router may not import layout itself). The package compiles without
 * Node's types, so files are read through a dynamic import typed with just
 * the calls used here.
 */

import type {
  EdgeEnd,
  EdgeRequest,
  Frame,
  Obstacle,
  Point,
  RouteInput,
  RouterOptions,
  Side,
} from './types';

interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string): string[];
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

const FS: string = 'node:fs';
const URL_: string = 'node:url';
const fs = (await import(FS)) as NodeFs;
const url = (await import(URL_)) as NodeUrl;

const DIR = url.fileURLToPath(
  new (
    globalThis as unknown as {
      URL: new (p: string, b: string) => { href: string };
    }
  ).URL('./__fixtures__/', (import.meta as unknown as { url: string }).url).href
);

/** The module's own source files (not tests or test helpers), by name. */
export function moduleSources(): { name: string; text: string }[] {
  const here = `${DIR}../`;
  return fs
    .readdirSync(here)
    .filter(
      f =>
        f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.startsWith('test-')
    )
    .sort()
    .map(name => ({ name, text: fs.readFileSync(here + name, 'utf8') }));
}

/** One laid-out corpus diagram. */
export interface Fixture extends RouteInput {
  name: string;
  frames: Frame[];
  /** The router options the routing module passes. */
  options: RouterOptions;
  /** The route today's layout draws for each edge. */
  current: Map<string, Point[]>;
}

/** The names of every fixture, sorted. */
export function fixtureNames(): string[] {
  return fs
    .readdirSync(DIR)
    .filter(f => f.endsWith('.jsonl'))
    .map(f => f.slice(0, -6))
    .sort();
}

function pairs(flat: number[]): Point[] {
  const out: Point[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2)
    out.push({ x: flat[i] as number, y: flat[i + 1] as number });
  return out;
}

interface Line {
  name?: string;
  frame?: string;
  node?: string;
  edge?: string;
  outline?: number;
  polygons?: number[][];
  box?: [number, number, number, number];
  options?: RouterOptions;
  from?: EdgeEnd;
  to?: EdgeEnd;
  loopSide?: Side;
  waypoints?: number[];
  label?: [number, number];
  current?: number[];
}

/** Reads one fixture. */
export function readFixture(name: string): Fixture {
  const text = fs.readFileSync(`${DIR}${name}.jsonl`, 'utf8');
  const out: Fixture = {
    name,
    obstacles: [],
    frames: [],
    edges: [],
    options: {},
    current: new Map(),
  };
  const outlines = new Map<number, number[][]>();
  for (const raw of text.split('\n')) {
    if (!raw) continue;
    const l = JSON.parse(raw) as Line;
    const [x, y, w, h] = l.box ?? [0, 0, 0, 0];
    if (l.options) out.options = l.options;
    if (l.polygons && l.outline !== undefined)
      outlines.set(l.outline, l.polygons);
    else if (l.node) {
      const o: Obstacle = { id: l.node, x, y, w, h };
      const polys =
        l.outline === undefined ? undefined : outlines.get(l.outline);
      if (polys)
        o.outline = polys.map(p =>
          pairs(p).map(q => ({ x: q.x + x, y: q.y + y }))
        );
      out.obstacles.push(o);
    } else if (l.frame) out.frames.push({ id: l.frame, x, y, w, h });
    else if (l.edge && l.from && l.to) {
      const e: EdgeRequest = { id: l.edge, from: l.from, to: l.to };
      if (l.loopSide) e.loopSide = l.loopSide;
      if (l.waypoints) e.waypoints = pairs(l.waypoints);
      if (l.label) e.label = { w: l.label[0], h: l.label[1] };
      out.edges.push(e);
      out.current.set(l.edge, pairs(l.current ?? []));
    }
  }
  return out;
}
