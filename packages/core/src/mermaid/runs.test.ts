import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce/coerce';
import { fromMermaid } from './from-mermaid';

function read(text: string) {
  const r = fromMermaid(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r;
}

describe('formatting in Mermaid labels, read as runs', () => {
  it('reads Markdown emphasis and HTML tags into runs', () => {
    const r = read(
      'flowchart LR\n  A["`**Orders** API _v2_`"] -->|see <u>the</u> <s>old</s> runbook| B["<b>Pay</b>ments"]'
    );
    const [a, b] = r.doc.nodes;
    expect(a?.label).toBe('Orders API v2');
    expect(a?.labelRuns).toEqual([
      { text: 'Orders', fontWeight: 700 },
      { text: ' API ' },
      { text: 'v2', italic: true },
    ]);
    expect(b?.labelRuns).toEqual([
      { text: 'Pay', fontWeight: 700 },
      { text: 'ments' },
    ]);
    expect(r.doc.edges[0]?.labelRuns).toEqual([
      { text: 'see ' },
      { text: 'the', underline: true },
      { text: ' ' },
      { text: 'old', strikethrough: true },
      { text: ' runbook' },
    ]);
    expect(r.warnings.map(w => w.code)).not.toContain('formatting-dropped');
    expect(coerceDoc(r.doc).notes).toEqual([]);
  });

  it('says a whole bold label in style, and warns of what no run holds', () => {
    const r = read(
      'flowchart LR\n  A["<b>All</b>"] --> B["<sup>2</sup> <span>x</span>"]'
    );
    expect(r.doc.nodes[0]).toMatchObject({
      label: 'All',
      style: { fontWeight: 700 },
    });
    expect(r.doc.nodes[0]?.labelRuns).toBeUndefined();
    expect(r.warnings.map(w => w.code)).toContain('formatting-dropped');
    expect(coerceDoc(r.doc).notes).toEqual([]);
  });
});
