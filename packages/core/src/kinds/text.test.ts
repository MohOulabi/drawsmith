/* A kind's own text, read and written: the timeline's form, the promise
   that text growing at its end keeps every id, and how a list of kinds is
   asked. */

import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { defineKind, type Kind } from './kind';
import { kindProblems } from './problems';
import { TIMELINE, TIMELINE_HEADER } from './test-timeline';
import { readKindText, writeKindText } from './text';

const TEXT = `${TIMELINE_HEADER}\nFounded\nLaunch\nToday\n`;

/** Every id the document holds, with what it is. */
function ids(doc: DiagramDoc): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of doc.nodes) out.set(n.id, `node ${n.label}`);
  for (const e of doc.edges) out.set(e.id, `edge ${e.from} ${e.to}`);
  return out;
}

describe("the timeline's text", () => {
  it('reads back to the text it was written from', () => {
    const read = readKindText(TEXT, [TIMELINE]);
    expect(read?.kind).toBe(TIMELINE);
    expect(read?.warnings).toEqual([]);
    expect(read?.doc.kind).toBe('custom:timeline');
    expect(read?.doc.nodes.map(n => n.label)).toEqual([
      'Founded',
      'Launch',
      'Today',
    ]);
    expect(read?.doc.edges.map(e => [e.from, e.to])).toEqual([
      ['event:1', 'event:2'],
      ['event:2', 'event:3'],
    ]);
    const written = read && writeKindText(read.doc, [TIMELINE]);
    expect(written).toEqual({ kind: TIMELINE, text: TEXT });
    expect(readKindText(TEXT, [TIMELINE])?.doc).toEqual(read?.doc);
  });

  it('is not taken without its first line', () => {
    expect(readKindText('Founded\nLaunch\n', [TIMELINE])).toBeNull();
    expect(readKindText('flowchart TD\n  A --> B\n', [TIMELINE])).toBeNull();
  });

  it('gives every element the same id as the text grows', () => {
    // Every prefix, cut anywhere, read as text still arriving: what an
    // earlier read gave, a later one gives under the same id.
    let before = new Map<string, string>();
    for (let end = 0; end <= TEXT.length; end++) {
      const read = readKindText(TEXT.slice(0, end), [TIMELINE], {
        streaming: true,
      });
      const now = read ? ids(read.doc) : new Map<string, string>();
      for (const [id, what] of before) expect(now.get(id)).toBe(what);
      before = now;
    }
    expect(before.size).toBe(5);
  });

  it('leaves an unfinished last line out while text arrives', () => {
    const cut = `${TIMELINE_HEADER}\nFounded\nLau`;
    const arriving = readKindText(cut, [TIMELINE], { streaming: true });
    expect(arriving?.doc.nodes.map(n => n.label)).toEqual(['Founded']);
    const whole = readKindText(cut, [TIMELINE]);
    expect(whole?.doc.nodes.map(n => n.label)).toEqual(['Founded', 'Lau']);
  });
});

describe('a list of kinds asked for text', () => {
  const greedy = defineKind({
    name: 'custom:greedy',
    read: () => ({ doc: { version: 1, nodes: [], edges: [] } }),
  });
  const broken = defineKind({
    name: 'custom:broken',
    read: () => {
      throw new Error('no');
    },
    write: () => {
      throw new Error('no');
    },
  });

  it('asks in the order given, the first that takes the text winning', () => {
    expect(readKindText(TEXT, [greedy, TIMELINE])?.kind).toBe(greedy);
    expect(readKindText(TEXT, [TIMELINE, greedy])?.kind).toBe(TIMELINE);
  });

  it('names the document by the kind that read it', () => {
    expect(readKindText('anything', [greedy])?.doc.kind).toBe('custom:greedy');
  });

  it('passes over a read that throws or gives no document', () => {
    const empty = defineKind({
      name: 'custom:empty',
      read: () => ({}) as never,
    });
    expect(readKindText(TEXT, [broken, empty, TIMELINE])?.kind).toBe(TIMELINE);
    expect(readKindText(TEXT, undefined)).toBeNull();
    expect(readKindText(TEXT, [])).toBeNull();
  });

  it('writes only a document of a kind given that writes', () => {
    const doc = readKindText(TEXT, [TIMELINE])?.doc as DiagramDoc;
    expect(writeKindText(doc, [])).toBeNull();
    expect(writeKindText(doc, [greedy])).toBeNull();
    expect(
      writeKindText({ ...doc, kind: 'custom:broken' }, [broken])
    ).toBeNull();
  });

  it('keeps a document of a kind nobody gave as it was, through JSON', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'custom:unheard',
      nodes: [{ id: 'a', label: 'A', meta: { lane: 2 } }],
      edges: [],
      meta: { owner: 'x' },
    };
    const json = JSON.stringify(doc);
    const back = coerceDoc(JSON.parse(json)).doc;
    expect(JSON.stringify(back)).toBe(json);
    expect(writeKindText(back, [TIMELINE])).toBeNull();
  });
});

describe('the checker on read and write', () => {
  it('takes functions and names anything else', () => {
    expect(kindProblems(TIMELINE)).toEqual([]);
    expect(
      kindProblems({
        name: 'custom:x',
        read: 1,
        write: 'no',
      } as unknown as Kind)
    ).toEqual([
      'read must be a function from text to a document of the kind, or null',
      'write must be a function from a document of the kind to text',
    ]);
  });
});
