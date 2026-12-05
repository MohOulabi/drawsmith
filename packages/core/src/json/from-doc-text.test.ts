import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { fromDocText } from './from-doc-text';

const CORPUS = here('../../../../corpus');

/** Every JSON document of the corpus, as `[path, text]`. */
const FILES: [string, string][] = listFiles(`${CORPUS}/json`, '.json').map(
  f => [f.slice(CORPUS.length + 1), readText(f)]
);

/** Every element of a document by id, as JSON text. */
function elements(doc: DiagramDoc): Map<string, string> {
  const out = new Map<string, string>();
  for (const el of [...doc.nodes, ...doc.edges, ...(doc.groups ?? [])])
    out.set(el.id, JSON.stringify(el));
  return out;
}

/** The fields an element may gain once what they name arrives: a line
 *  waits for its ends, and a `group` or a lifeline for what it names. */
function withoutLate(json: string): string {
  const el = JSON.parse(json) as Record<string, unknown>;
  delete el.group;
  delete el.lifeline;
  delete el.lifelineTo;
  return JSON.stringify(el);
}

describe('fromDocText', () => {
  it('reads a whole document as coerceDoc does', () => {
    const text = '{"version":1,"nodes":[{"id":"a"},{"id":"b"}],"edges":[]}';
    const r = fromDocText(text);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.doc).toEqual(coerceDoc(JSON.parse(text)).doc);
    expect(r.partial).toBeUndefined();
    expect(r.warnings).toEqual([]);
  });

  it('holds back the last element until it is whole', () => {
    const r = fromDocText(
      '{"version":1,"nodes":[{"id":"a","label":"A"},{"id":"b","lab',
      { streaming: true }
    );
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.doc.nodes.map(n => n.id)).toEqual(['a']);
    expect(r.partial).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it('holds back a field still being written', () => {
    const r = fromDocText('{"version":1,"nodes":[{"id":"a"}],"direction":"L', {
      streaming: true,
    });
    expect(r.status === 'ok' && r.doc.direction).toBeUndefined();
    const whole = fromDocText(
      '{"version":1,"nodes":[{"id":"a"}],"direction":"LR"',
      { streaming: true }
    );
    expect(whole.status === 'ok' && whole.doc.direction).toBe('LR');
  });

  it('reads nodes keyed by id as they arrive', () => {
    const r = fromDocText('{"nodes":{"a":{"label":"A"},"b":{"label"', {
      streaming: true,
    });
    expect(r.status === 'ok' && r.doc.nodes.map(n => n.id)).toEqual(['a']);
  });

  it('keeps quiet about lines and groups whose other end has not arrived', () => {
    const text =
      '{"version":1,"nodes":[{"id":"a","group":"g"}],"edges":[{"id":"e","from":"a","to":"b"}]';
    const r = fromDocText(text, { streaming: true });
    expect(r.status).toBe('ok');
    expect(r.warnings).toEqual([]);
    const done = fromDocText(`${text}}`);
    expect(done.warnings.map(w => w.code).sort()).toEqual([
      'dropped-edge',
      'dropped-reference',
    ]);
  });

  it('is not a document yet while it has no node or group', () => {
    expect(fromDocText('', { streaming: true })).toEqual({
      status: 'empty',
      reason: 'empty',
      warnings: [],
      partial: true,
    });
    expect(
      fromDocText('{"version":1,"nodes":[{"id', { streaming: true })
    ).toMatchObject({ status: 'empty', reason: 'empty', partial: true });
    expect(fromDocText('{"version":1,"nodes":[]}')).toMatchObject({
      status: 'empty',
      reason: 'empty',
    });
    expect(fromDocText('{"version":1,"nodes":[]}').partial).toBeUndefined();
  });

  it('tells text that is not a JSON object', () => {
    expect(fromDocText('flowchart LR\n  a --> b')).toEqual({
      status: 'empty',
      reason: 'not-json',
      warnings: [],
    });
    expect(fromDocText('[1, 2]', { streaming: true }).status).toBe('empty');
  });

  it('ignores what follows the object', () => {
    const r = fromDocText(
      '  {"version":1,"nodes":[{"id":"a"}],"edges":[]}\n```\nThat is all.',
      {
        streaming: true,
      }
    );
    expect(r.status).toBe('ok');
    expect(r.partial).toBeUndefined();
    expect(r.warnings).toEqual([]);
  });

  it('reads text that stops being JSON up to the last part that was whole', () => {
    const r = fromDocText(
      '{"version":1,\n"nodes":[{"id":"a"},{"id":"b"},{"id":c}],"edges":[]}',
      { streaming: true }
    );
    expect(r.status === 'ok' && r.doc.nodes.map(n => n.id)).toEqual(['a', 'b']);
    expect(r.partial).toBeUndefined();
    expect(r.warnings[0]).toMatchObject({
      code: 'invalid-json',
      line: 2,
      column: 31,
    });
  });

  it('says when a complete text ends before the document does', () => {
    const r = fromDocText('{"nodes":[{"id":"a"},{"id":"b"');
    expect(r.status === 'ok' && r.doc.nodes.map(n => n.id)).toEqual(['a']);
    expect(r.warnings[0]?.code).toBe('unfinished-json');
  });

  it('reads strings that hold brackets, quotes and escapes', () => {
    const text = String.raw`{"nodes":[{"id":"a","label":"} ] \" \\ {"},{"id":"b"}]}`;
    const r = fromDocText(text);
    expect(r.status === 'ok' && r.doc.nodes.map(n => n.label)).toEqual([
      '} ] " \\ {',
      undefined,
    ]);
  });

  it('never throws on deep nesting', () => {
    const deep = `{"nodes":[{"id":"a","meta":${'['.repeat(20000)}`;
    expect(() => fromDocText(deep, { streaming: true })).not.toThrow();
    expect(() => fromDocText(`${deep}${']'.repeat(20000)}}]}`)).not.toThrow();
  });
});

describe('every prefix of every JSON file in the corpus', () => {
  it('has files to read', () => {
    expect(FILES.length).toBeGreaterThan(30);
  });

  it.each(FILES)(
    '%s gives ok or empty, and never changes what it read',
    (_, text) => {
      let before = new Map<string, string>();
      for (let n = 0; n <= text.length; n++) {
        const r = fromDocText(text.slice(0, n), { streaming: true });
        if (r.status !== 'ok' && r.status !== 'empty')
          throw new Error(`prefix ${n}: ${JSON.stringify(r)}`);
        if (r.warnings.some(w => 'line' in w))
          throw new Error(`prefix ${n}: ${JSON.stringify(r.warnings)}`);
        if (r.status !== 'ok') {
          if (before.size > 0) throw new Error(`prefix ${n} lost the document`);
          continue;
        }
        const now = elements(r.doc);
        for (const [id, el] of before) {
          const later = now.get(id);
          if (later === undefined) throw new Error(`prefix ${n} lost "${id}"`);
          if (later !== el && withoutLate(later) !== withoutLate(el))
            throw new Error(`prefix ${n} changed "${id}": ${el} -> ${later}`);
        }
        before = now;
      }
      const whole = fromDocText(text);
      expect(whole.status).toBe('ok');
      if (whole.status === 'ok')
        expect(whole.doc).toEqual(coerceDoc(JSON.parse(text)).doc);
    }
  );
});
