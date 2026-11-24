import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce/coerce';
import { HOST_SHAPE_WORDS, MERMAID_LOSSES } from '../../svg/scene-words.losses';
import { hostShapes, sceneWords } from '../../svg/test-docs';
import { TEST_SHAPE_SETS } from '../../svg/test-shapes';
import { MERMAID_WRITE_TYPES, toMermaid } from './to-mermaid';

/* The document every output is held to, written as each Mermaid type.
   Mermaid has no opacity and no shadow, and only some types have a link, so each writer
   must say what it left out: never a loss without a word. The counts are
   exact, so a writer that stops saying one fails here. */
describe('the scene words document as Mermaid', () => {
  const doc = coerceDoc(sceneWords().doc).doc;

  it('has a row for every type that is written', () => {
    expect(Object.keys(MERMAID_LOSSES).sort()).toEqual(
      [...MERMAID_WRITE_TYPES].sort()
    );
  });

  it.each(MERMAID_WRITE_TYPES)('%s', type => {
    const row = MERMAID_LOSSES[type];
    if (!row) throw new Error(`no row for ${type}`);
    const out = toMermaid(doc, { type });
    expect(out.type).toBe(type);
    const counts: Record<string, number> = {};
    for (const w of out.warnings) counts[w.code] = (counts[w.code] ?? 0) + 1;
    expect(counts).toEqual(row.warnings);
    expect(out.text.includes('https://example.com/docs?page=1&tab=2')).toBe(
      row.link
    );
    // Opacity is in no Mermaid text.
    expect(out.text).not.toContain('opacity');
    const said = (word: string): boolean =>
      out.warnings.some(w => w.message.includes(word));
    /* What is lost is said: by its own name, with the whole style, or
       with the element when the type has no place for it at all. */
    const skipped = (id: string): boolean =>
      out.warnings.some(
        w => w.code === 'skipped' && w.message.startsWith(`"${id}"`)
      );
    if (!row.link) expect(said('link') || skipped('linked')).toBe(true);
    expect(said('"opacity"') || said('style') || skipped('over')).toBe(true);
    // A shadow is in no Mermaid text either, and is said the same way.
    expect(out.text).not.toContain('shadow');
    expect(said('"shadow"') || said('style') || skipped('small')).toBe(true);
  });
});

/* A host's shape, which no Mermaid type can draw: each type writes it as
   a built-in and says so once for each shape name, with the definition
   and without. */
describe('the host shapes document as Mermaid', () => {
  const doc = coerceDoc(hostShapes().doc).doc;
  const { standIns, given, bare } = HOST_SHAPE_WORDS.mermaid;

  it.each(MERMAID_WRITE_TYPES)('%s', type => {
    for (const shapes of [TEST_SHAPE_SETS.card, undefined]) {
      const out = toMermaid(doc, { type, ...(shapes ? { shapes } : {}) });
      const said = out.warnings.filter(w => w.code === 'stand-in');
      expect(said).toHaveLength(standIns);
      expect(said.map(w => [w.hostShape?.shape, w.hostShape?.standIn])).toEqual(
        [
          ['custom:fixture-card', shapes ? given : bare],
          ['custom:not-given', 'rect'],
        ]
      );
    }
  });

  it('writes the card as its stand-in in a flowchart, and keeps its name', () => {
    const out = toMermaid(doc, {
      type: 'flowchart',
      shapes: TEST_SHAPE_SETS.card,
    });
    expect(out.text).toContain('  card(Card)\n');
    expect(out.text).toContain('  stray[Stray]\n');
    expect(out.text).toContain(
      '  class card,faint drawsmith-custom-fixture-card\n'
    );
  });
});
