import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { renderDiagram } from '../render/render';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', label: 'A' }],
  edges: [],
};

/** `DOC` with `notation` as given, read. */
function read(notation: unknown): ReturnType<typeof coerceDoc> {
  return coerceDoc({ ...DOC, notation });
}

describe("a document's notation", () => {
  it.each([
    [{ name: 'mermaid' }],
    [{ name: 'mermaid', type: 'timeline' }],
    [{ name: 'mermaid', type: 'c4', variant: 'C4Container' }],
    [{ name: 'drawio' }],
    // Words this release has never met, as a later reader may give them.
    [{ name: 'plantuml', type: 'use-case', variant: 'v2.1' }],
    [{ name: 'acme:boards', type: 'a_b' }],
  ])('%j is valid and comes back as it is', notation => {
    const doc = { ...DOC, notation };
    expect(validateDoc(doc).ok).toBe(true);
    expect(coerceDoc(doc)).toEqual({ doc, notes: [] });
  });

  it.each([
    ['text', 'mermaid'],
    ['a number', 4],
    ['a list', ['mermaid']],
    ['no name', { type: 'timeline' }],
    ['a name that is not a word', { name: 'mer maid', type: 'timeline' }],
    ['an empty name', { name: '' }],
    ['a name too long', { name: 'a'.repeat(65) }],
  ])('given as %s is left out', (_, notation) => {
    const out = read(notation);
    expect(out.doc.notation).toBeUndefined();
    expect(out.notes.map(n => n.code)).toContain('dropped-value');
    expect(validateDoc({ ...DOC, notation }).ok).toBe(false);
  });

  it('keeps its name when its type or variant cannot be read', () => {
    const out = read({ name: 'mermaid', type: 7, variant: '<b>' });
    expect(out.doc.notation).toEqual({ name: 'mermaid' });
  });

  it('keeps a field of it that this release does not know', () => {
    const out = read({ name: 'drawio', page: 2 });
    expect(out.doc.notation).toEqual({ name: 'drawio' });
    expect(out.doc.meta).toEqual({ $drawsmith: { notation: { page: 2 } } });
    expect(coerceDoc(out.doc).doc).toEqual(out.doc);
  });

  it('changes nothing that is drawn', async () => {
    const plain = await renderDiagram(DOC);
    const said = await renderDiagram({
      ...DOC,
      notation: { name: 'mermaid', type: 'kanban' },
    });
    if (plain.status !== 'ok' || said.status !== 'ok') throw new Error('draw');
    expect(said.svg).toBe(plain.svg);
    expect(said.warnings).toEqual([]);
  });
});
