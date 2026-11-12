/*
 * Corpus fixtures for the keeper's tests; nothing in the module's entry
 * imports this. The fixtures are corpus diagrams laid out by the real
 * layout chain and written as JSON Lines by scripts/arrange/fixtures.ts
 * (the keeper may not import layout itself). The package compiles without
 * Node's types, so files are read through a dynamic import typed with just
 * the calls used here.
 */

import type { ArrangeFrame, ArrangeInput, Flow } from './types';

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

interface Line {
  name?: string;
  flow?: Flow;
  frame?: string;
  parent?: string;
  pad?: [number, number, number, number];
  minW?: number;
  box?: string;
  at?: [number, number, number, number];
  from?: string;
  to?: string;
}

/** A laid-out corpus diagram as the keeper's input: every box placed and
 *  not pinned, every frame, every connection. */
export function readFixture(name: string): Required<ArrangeInput> {
  const text = fs.readFileSync(`${DIR}${name}.jsonl`, 'utf8');
  const out: Required<ArrangeInput> = {
    boxes: [],
    frames: [],
    links: [],
    flow: 'TB',
  };
  for (const raw of text.split('\n')) {
    if (!raw) continue;
    const l = JSON.parse(raw) as Line;
    if (l.name) out.flow = l.flow ?? 'TB';
    else if (l.box && l.at) {
      const [x, y, w, h] = l.at;
      out.boxes.push({
        id: l.box,
        x,
        y,
        w,
        h,
        ...(l.frame && { frame: l.frame }),
      });
    } else if (l.frame) {
      const f: ArrangeFrame = { id: l.frame };
      if (l.parent) f.frame = l.parent;
      if (l.pad) f.pad = l.pad;
      if (l.minW !== undefined) f.minW = l.minW;
      out.frames.push(f);
    } else if (l.from && l.to) out.links.push({ from: l.from, to: l.to });
  }
  return out;
}
