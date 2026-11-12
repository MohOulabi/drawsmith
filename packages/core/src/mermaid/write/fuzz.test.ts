import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../../coerce';
import { garbage, mulberry32, validDoc } from '../../coerce/test-docs';
import type { DiagramDoc } from '../../model/types';
import { validateDoc } from '../../schema';
import { fromMermaid } from '../from-mermaid';
import type { MermaidWriteType } from './to-mermaid';
import { MERMAID_WRITE_TYPES, toMermaid } from './to-mermaid';

/** Codes the reader gives text it cannot read: the writer must never
 *  write such text. */
const SYNTAX = new Set([
  'invalid-line',
  'foreign-syntax',
  'unterminated-string',
  'unclosed-bracket',
  'unclosed-block',
  'unexpected-end',
  'misplaced-section',
  'internal-error',
]);

/** Why writing `doc` as `type` is not acceptable, or null. */
function problem(doc: DiagramDoc, type?: MermaidWriteType): string | null {
  const w = toMermaid(doc, type ? { type } : {});
  const failed = w.warnings.find(x => x.code === 'internal-error');
  if (failed) return failed.message;
  if (toMermaid(doc, type ? { type } : {}).text !== w.text)
    return 'not deterministic';
  const r = fromMermaid(w.text);
  if (r.status !== 'ok') return `read back as ${r.status}:\n${w.text}`;
  const bad = r.warnings.find(x => SYNTAX.has(x.code));
  if (bad) return `${bad.code} at line ${bad.line}: ${bad.message}\n${w.text}`;
  const c = coerceDoc(r.doc);
  if (c.notes.length) return `coerceDoc: ${JSON.stringify(c.notes[0])}`;
  const v = validateDoc(r.doc);
  return v.ok ? null : `invalid: ${JSON.stringify(v.issues[0])}`;
}

describe('generated documents', { timeout: 120_000 }, () => {
  it.each([undefined, ...MERMAID_WRITE_TYPES])(
    'written as %s, read back cleanly',
    type => {
      const rand = mulberry32(type ? type.length * 7919 : 11);
      const failures: string[] = [];
      for (let i = 0; i < 150; i++) {
        const doc = validDoc(rand, 1 + Math.floor(rand() * 14));
        const p = problem(doc, type);
        if (p) failures.push(`${i}: ${p}`);
      }
      expect(failures.slice(0, 2)).toEqual([]);
    }
  );

  it('never throws on input that is not a document', () => {
    const rand = mulberry32(5);
    for (let i = 0; i < 300; i++) {
      const junk = garbage(rand) as DiagramDoc;
      const w = toMermaid(junk);
      expect(typeof w.text).toBe('string');
    }
    for (const junk of [null, undefined, 3, 'x', [], {}, { nodes: 1 }])
      expect(typeof toMermaid(junk as unknown as DiagramDoc).text).toBe(
        'string'
      );
  });
});
