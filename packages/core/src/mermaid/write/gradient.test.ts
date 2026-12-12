import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce/coerce';
import { gradients } from '../../svg/test-docs';
import { MERMAID_WRITE_TYPES, toMermaid } from './to-mermaid';

/* Mermaid draws no gradient, so every type that writes the document says
   it left `gradient` out: by its own name, as every style property is
   named, once for the document with the first element that has it; or
   with the whole element when the type has no place for it. The fill
   it starts from is still written. */
describe('a fill that fades into a second colour, as Mermaid', () => {
  const doc = coerceDoc(gradients().doc).doc;

  it('is named by its own name in a flowchart, the fill kept', () => {
    const out = toMermaid(doc, { type: 'flowchart' });
    expect(
      out.warnings
        .filter(w => w.message.includes('"gradient"'))
        .map(w => [w.code, w.message])
    ).toEqual([
      [
        'dropped',
        'The style property "gradient" cannot be written in Mermaid and was left out (first on "sky").',
      ],
    ]);
    expect(out.text).not.toContain('gradient');
    expect(out.text).toContain('fill:#1e293b');
  });

  it.each(MERMAID_WRITE_TYPES)('is never lost without a word in %s', type => {
    const out = toMermaid(doc, { type });
    expect(
      out.warnings.some(
        w =>
          (w.code === 'dropped' || w.code === 'skipped') &&
          (w.message.includes('"gradient"') ||
            w.id === 'sky' ||
            w.message.includes('"sky"'))
      ),
      type
    ).toBe(true);
  });
});
