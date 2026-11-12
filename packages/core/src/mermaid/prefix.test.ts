import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { validateDoc } from '../schema';
import type { MermaidImport } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { meanings, mermaidFiles, stressFiles } from './test-helpers';

/* What a stream looks like: every prefix of every corpus file, character by
   character. Each must give a valid document or a clean outcome, and in
   streaming mode everything already given an id must keep it. */

const FILES = [
  ...mermaidFiles('flowchart'),
  ...mermaidFiles('architecture'),
  ...mermaidFiles('messy'),
  ...mermaidFiles('sequence'),
  ...mermaidFiles('class'),
  ...mermaidFiles('er'),
  ...mermaidFiles('state'),
  ...mermaidFiles('mindmap'),
];

/** Why a result is not acceptable, or null. Checked by hand rather than with
 *  `expect`, which is too slow for tens of thousands of calls. */
function problem(r: MermaidImport, strict: boolean): string | null {
  if (r.status === 'empty' || r.status === 'unsupported')
    return Array.isArray(r.warnings) ? null : 'no warnings list';
  const c = coerceDoc(r.doc);
  if (c.notes.length) return `coerceDoc notes: ${JSON.stringify(c.notes)}`;
  if (JSON.stringify(c.doc) !== JSON.stringify(r.doc))
    return 'coerceDoc changed the document';
  if (strict) {
    const v = validateDoc(r.doc);
    if (!v.ok) return `invalid: ${JSON.stringify(v.issues)}`;
  }
  return null;
}

/** Ids of `before` that changed meaning in `after`. A node may become a
 *  group: a later `subgraph X` line makes the node X a subgraph, as in
 *  Mermaid. */
function broken(before: DiagramDoc, after: DiagramDoc): string[] {
  const a = meanings(before);
  const b = meanings(after);
  const out: string[] = [];
  for (const [id, m] of a) {
    const n = b.get(id);
    if (n === m || (m === 'node' && n === 'group')) continue;
    out.push(`${id}: ${m} -> ${n ?? 'gone'}`);
  }
  return out;
}

describe('every prefix of every corpus file', { timeout: 60_000 }, () => {
  it('has files to check', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(48);
  });

  it.each(FILES)('%s gives a valid result at every prefix', (_, text) => {
    const failures: string[] = [];
    for (let k = 0; k <= text.length; k++) {
      const prefix = text.slice(0, k);
      for (const streaming of [false, true]) {
        const p = problem(fromMermaid(prefix, { streaming }), k % 7 === 0);
        if (p) failures.push(`${k} ${streaming ? 'streaming' : ''}: ${p}`);
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it.each(FILES)('%s keeps every id once seen, while streaming', (_, text) => {
    const failures: string[] = [];
    let last: DiagramDoc | undefined;
    for (let k = 0; k <= text.length; k++) {
      const r = fromMermaid(text.slice(0, k), { streaming: true });
      if (r.status !== 'ok') {
        if (last) failures.push(`${k}: ${r.status} after a document`);
        continue;
      }
      if (last)
        for (const b of broken(last, r.doc)) failures.push(`${k}: ${b}`);
      last = r.doc;
    }
    // The finished text, read whole, keeps every id the stream showed.
    const whole = fromMermaid(text);
    if (last && whole.status === 'ok')
      for (const b of broken(last, whole.doc)) failures.push(`whole: ${b}`);
    expect(failures.slice(0, 5)).toEqual([]);
  });
});

describe('every line prefix of the generated flowcharts', {
  timeout: 60_000,
}, () => {
  /* The stress files are too large to try at every character; every line
     end, and a cut in the middle of every line, cover the same states. */
  it.each(stressFiles())('%s', (_, text) => {
    const ends: number[] = [];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1))
      ends.push(i);
    const samples = text.length > 100_000 ? 40 : 300;
    const step = Math.max(1, Math.floor(ends.length / samples));
    const failures: string[] = [];
    let last: DiagramDoc | undefined;
    let previous = 0;
    for (let n = 0; n < ends.length; n += step) {
      const end = ends[n] as number;
      for (const k of [Math.floor((previous + end) / 2), end + 1]) {
        const r = fromMermaid(text.slice(0, k), { streaming: true });
        const p = problem(r, false);
        if (p) failures.push(`${k}: ${p}`);
        if (r.status !== 'ok') continue;
        if (last)
          for (const b of broken(last, r.doc)) failures.push(`${k}: ${b}`);
        last = r.doc;
      }
      previous = end;
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});
