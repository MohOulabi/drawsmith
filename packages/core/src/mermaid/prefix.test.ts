import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { validateDoc } from '../schema';
import type { FromMermaidOptions, FromMermaidResult } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { loadMermaid } from './load';
import { meanings, mermaidFiles, stressFiles } from './test-helpers';

/* What a stream looks like: every prefix of every corpus file, character by
   character. Each must give a valid document or a clean outcome, and in
   streaming mode everything already given an id must keep it. Both ways of
   reading are held to it: `fromMermaid`, and `loadMermaid`, which loads
   the reader for a type when its header is seen. */

type Read = (
  text: string,
  options?: FromMermaidOptions
) => FromMermaidResult | Promise<FromMermaidResult>;

const READS: [string, Read][] = [
  ['fromMermaid', fromMermaid],
  ['loadMermaid', loadMermaid],
];

const FILES = [
  ...mermaidFiles('flowchart'),
  ...mermaidFiles('architecture'),
  ...mermaidFiles('messy'),
  ...mermaidFiles('sequence'),
  ...mermaidFiles('class'),
  ...mermaidFiles('er'),
  ...mermaidFiles('state'),
  ...mermaidFiles('mindmap'),
  ...mermaidFiles('requirement'),
  ...mermaidFiles('timeline'),
  ...mermaidFiles('c4'),
  ...mermaidFiles('journey'),
  ...mermaidFiles('kanban'),
];

/** Why a result is not acceptable, or null. Checked by hand rather than with
 *  `expect`, which is too slow for tens of thousands of calls. */
function problem(r: FromMermaidResult, strict: boolean): string | null {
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

describe.each(READS)(
  'every prefix of every corpus file, read by %s',
  {
    timeout: 60_000,
  },
  (_, read) => {
    it('has files to check', () => {
      expect(FILES.length).toBeGreaterThanOrEqual(48);
    });

    it.each(FILES)(
      '%s gives a valid result at every prefix',
      async (_, text) => {
        const failures: string[] = [];
        for (let k = 0; k <= text.length; k++) {
          const prefix = text.slice(0, k);
          for (const streaming of [false, true]) {
            const p = problem(await read(prefix, { streaming }), k % 7 === 0);
            if (p) failures.push(`${k} ${streaming ? 'streaming' : ''}: ${p}`);
          }
        }
        expect(failures.slice(0, 5)).toEqual([]);
      }
    );

    it.each(FILES)(
      '%s keeps every id once seen, while streaming',
      async (_, text) => {
        const failures: string[] = [];
        let last: DiagramDoc | undefined;
        for (let k = 0; k <= text.length; k++) {
          const r = await read(text.slice(0, k), { streaming: true });
          if (r.status !== 'ok') {
            if (last) failures.push(`${k}: ${r.status} after a document`);
            continue;
          }
          if (last)
            for (const b of broken(last, r.doc)) failures.push(`${k}: ${b}`);
          last = r.doc;
        }
        // The finished text, read whole, keeps every id the stream showed.
        const whole = await read(text);
        if (last && whole.status === 'ok')
          for (const b of broken(last, whole.doc)) failures.push(`whole: ${b}`);
        expect(failures.slice(0, 5)).toEqual([]);
      }
    );
  }
);

/** How many statements in `text` give `id` rows: each `{ }` block that
 *  opens on a line starting with the id (or `class <id>`), and each
 *  `<id> : member` line. Close enough for the corpus files. */
function rowStatements(text: string, id: string): number {
  let n = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const head = line.startsWith(`class ${id}`)
      ? line.slice(6 + id.length)
      : line.startsWith(id)
        ? line.slice(id.length)
        : null;
    if (head === null || /^[\w-]/.test(head)) continue;
    if (head.includes('{') || /^\s*:/.test(head)) n++;
  }
  return n;
}

describe('boxes whose rows arrive in a block, while streaming', {
  timeout: 60_000,
}, () => {
  /* An ER entity's or a class's `{ }` block, and a state note running to
     `end note`, are held back until they close, so a box never shows part
     of one: its rows change only once per statement that gives it rows,
     and a note's text, once shown, is all of it. */
  it.each([
    ...mermaidFiles('class'),
    ...mermaidFiles('er'),
    ...mermaidFiles('state'),
  ])('%s', (_, text) => {
    const rows = new Map<string, string>();
    const changes = new Map<string, number>();
    const notes = new Map<string, string>();
    const failures: string[] = [];
    for (let k = 0; k <= text.length; k++) {
      const r = fromMermaid(text.slice(0, k), { streaming: true });
      if (r.status !== 'ok') continue;
      for (const n of r.doc.nodes) {
        const now = JSON.stringify(n.compartments ?? null);
        if (now !== (rows.get(n.id) ?? 'null')) {
          rows.set(n.id, now);
          changes.set(n.id, (changes.get(n.id) ?? 0) + 1);
        }
        if (n.shape !== 'note') continue;
        const was = notes.get(n.id);
        if (was !== undefined && was !== n.label)
          failures.push(`${k}: ${n.id} was "${was}", now "${n.label}"`);
        notes.set(n.id, n.label ?? '');
      }
    }
    for (const [id, n] of changes) {
      const most = rowStatements(text, id.replace(/^"(.*)"$/, '$1'));
      if (n > most)
        failures.push(`${id}: rows changed ${n} times, ${most} statements`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});

describe.each(READS)(
  'every line prefix of the generated flowcharts, read by %s',
  {
    timeout: 60_000,
  },
  (_, read) => {
    /* The stress files are too large to try at every character; every line
     end, and a cut in the middle of every line, cover the same states. */
    it.each(stressFiles())('%s', async (_, text) => {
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
          const r = await read(text.slice(0, k), { streaming: true });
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
  }
);
