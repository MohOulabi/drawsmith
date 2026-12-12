import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce/coerce';
import { labelFills } from '../../svg/test-docs';
import { MERMAID_WRITE_TYPES, toMermaid } from './to-mermaid';

/* Mermaid has no ground for a line's labels, so every type that writes
   the document says it left `labelFill` out: by its own name, as every
   style property is named, once for the document with the first line
   that has it; or with the whole style of a line, or with the line or
   its labels when the type has no place for them at all. */
describe("a line's own label ground as Mermaid", () => {
  const doc = coerceDoc(labelFills().doc).doc;

  it('is named by its own name in a flowchart and in C4', () => {
    for (const type of ['flowchart', 'c4'] as const) {
      const out = toMermaid(doc, { type });
      expect(
        out.warnings
          .filter(w => w.message.includes('"labelFill"'))
          .map(w => [w.code, w.id, w.message]),
        type
      ).toEqual([
        [
          'dropped',
          'own',
          'The style property "labelFill" cannot be written in Mermaid and was left out (first on "own").',
        ],
      ]);
      expect(out.text).not.toContain('labelFill');
    }
  });

  it.each(MERMAID_WRITE_TYPES)('is never lost without a word in %s', type => {
    const out = toMermaid(doc, { type });
    expect(
      out.warnings.some(
        w =>
          (w.code === 'dropped' || w.code === 'skipped') &&
          (w.id === 'own' || w.message.includes('"own"'))
      )
    ).toBe(true);
  });
});
