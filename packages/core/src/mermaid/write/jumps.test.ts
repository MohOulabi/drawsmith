import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce/coerce';
import { lineJumps } from '../../svg/test-docs';
import { MERMAID_WRITE_TYPES, toMermaid } from './to-mermaid';

/* Mermaid draws no line jumps, so every type that writes
   the document says it left `jumps` out: by its own name, as every
   style property is named, once for the document with the first line
   that has it; or with the whole style of a line, or with the line or
   its labels when the type has no place for them at all. */
describe("a line's own jumps as Mermaid", () => {
  // The line that jumps first, so a type that leaves out every line and
  // names the first one names it.
  const given = lineJumps().doc;
  const doc = coerceDoc({
    ...given,
    edges: [
      ...given.edges.filter(e => e.id === 'a2'),
      ...given.edges.filter(e => e.id !== 'a2'),
    ],
  }).doc;

  it('is named by its own name in a flowchart and in C4', () => {
    for (const type of ['flowchart', 'c4'] as const) {
      const out = toMermaid(doc, { type });
      expect(
        out.warnings
          .filter(w => w.message.includes('"jumps"'))
          .map(w => [w.code, w.id, w.message]),
        type
      ).toEqual([
        [
          'dropped',
          'a2',
          'The style property "jumps" cannot be written in Mermaid and was left out (first on "a2").',
        ],
      ]);
      expect(out.text).not.toContain('jumps');
    }
  });

  it.each(MERMAID_WRITE_TYPES)('is never lost without a word in %s', type => {
    const out = toMermaid(doc, { type });
    expect(
      out.warnings.some(
        w =>
          (w.code === 'dropped' || w.code === 'skipped') &&
          (w.id === 'a2' || w.message.includes('"a2"'))
      )
    ).toBe(true);
  });
});
