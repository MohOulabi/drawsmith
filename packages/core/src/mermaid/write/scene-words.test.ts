import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce/coerce';
import {
  HOST_SHAPE_WORDS,
  MERMAID_LOSSES,
  RICH_TEXT_MERMAID,
} from '../../svg/scene-words.losses';
import {
  hostShapes,
  richText,
  sceneWords,
  sequenceFree,
} from '../../svg/test-docs';
import { TEST_SHAPE_SETS } from '../../svg/test-shapes';
import { fromMermaid } from '../from-mermaid';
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

/* A sequence diagram spaced by hand: Mermaid has no word for the room
   above a message, a lifeline pushed along or a header dropped, so the
   writer says once that positions were left out, and writes the messages
   in their order. */
describe('the hand spaced sequence document as Mermaid', () => {
  it('says the spacing was left out, once', () => {
    const out = toMermaid(coerceDoc(sequenceFree().doc).doc);
    expect(out.type).toBe('sequence');
    const positions = out.warnings.filter(
      w => w.code === 'dropped' && w.message.startsWith('A position')
    );
    expect(positions).toHaveLength(1);
    expect(out.text).not.toMatch(/room|drop/);
    expect(out.text.indexOf('Ask for payment')).toBeLessThan(
      out.text.indexOf('Ask again')
    );
  });
});

/* Labels in several looks: the flowchart keeps what Mermaid's labels can
   say and reads it back as runs; every other type says what it left out. */
describe('the rich text document as Mermaid', () => {
  const doc = coerceDoc(richText().doc).doc;

  it.each(MERMAID_WRITE_TYPES)('%s says what it keeps of the runs', type => {
    const out = toMermaid(doc, { type });
    const keeps = RICH_TEXT_MERMAID.keeps[type] ?? [];
    const said = out.warnings.filter(w =>
      /inside a (label|title)/.test(w.message)
    );
    if (keeps.length === 0) {
      expect(out.text).not.toContain('<b>');
      // nothing written in a type that drops a run passes in silence
      expect(
        said.length + out.warnings.filter(w => w.code === 'skipped').length
      ).toBeGreaterThan(0);
      return;
    }
    expect(out.text).toContain('<b>Orders</b>');
    expect(out.text).toContain('<i>beta</i>');
    expect(out.text).toContain('<u>guide</u>');
    expect(out.text).toContain('<s>old page</s>');
    // what labels cannot hold, said once for the first element that has
    // it, and the end labels' runs, which an end label never holds
    expect(said.map(w => w.id).sort()).toEqual(['api', 'calls']);
    const back = fromMermaid(out.text);
    if (back.status !== 'ok') throw new Error(back.status);
    expect(back.doc.nodes.find(n => n.id === 'api')?.labelRuns).toEqual(
      RICH_TEXT_MERMAID.api
    );
  });
});
