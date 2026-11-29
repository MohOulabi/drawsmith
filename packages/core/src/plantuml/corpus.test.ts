import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { readText } from '../schema/test-files';
import { fromPlantUML } from './from-plantuml';
import { CORPUS, expectValidDoc, plantumlEntries } from './test-helpers';

/** What the corpus counts, as its README says for each kind. */
function counts(doc: DiagramDoc, kind: string) {
  return kind === 'sequence'
    ? {
        nodes: doc.nodes.filter(n => n.shape === 'lifeline').length,
        edges: doc.edges.filter(x => x.variant === 'message').length,
        groups: doc.groups?.length ?? 0,
      }
    : {
        nodes: doc.nodes.length,
        edges: doc.edges.length,
        groups: doc.groups?.length ?? 0,
      };
}

const ENTRIES = plantumlEntries();

describe('the PlantUML corpus', () => {
  it('has files to check', () => {
    expect(ENTRIES.length).toBeGreaterThanOrEqual(3);
  });

  it.each(ENTRIES.map(e => [e.path, e] as const))(
    '%s is what its entry says',
    (path, e) => {
      const text = readText(`${CORPUS}/${path}`);
      const r = fromPlantUML(text);
      if (e.expect === 'unsupported') {
        expect(r).toMatchObject({ status: 'unsupported', type: e.kind });
        return;
      }
      expect(e.expect).toBe('import');
      const doc = expectValidDoc(r);
      expect(r).toMatchObject({ type: e.kind });
      expect(doc.notation).toEqual({ name: 'plantuml', type: e.kind });
      expect(counts(doc, e.kind)).toEqual({
        nodes: e.nodes,
        edges: e.edges,
        groups: e.groups ?? 0,
      });
      const d = e.detail ?? {};
      for (const [id, label] of Object.entries(d.labels ?? {}))
        expect(doc.nodes.find(n => n.id === id)?.label, id).toBe(label);
      for (const [id, rows] of Object.entries(d.members ?? {}))
        expect(
          (doc.nodes.find(n => n.id === id)?.compartments ?? []).flat().length,
          id
        ).toBe(rows);
      if (d.fragments !== undefined)
        expect(doc.nodes.filter(n => n.shape === 'fragment').length).toBe(
          d.fragments
        );
      if (d.notes !== undefined)
        expect(doc.nodes.filter(n => n.shape === 'note').length).toBe(d.notes);
      if (d.activations)
        expect(
          doc.nodes
            .filter(n => n.id.startsWith('activation:'))
            .map(n => ({
              on: n.lifeline,
              from: n.messageRange?.from,
              to: n.messageRange?.to,
            }))
        ).toEqual(d.activations);
    }
  );

  it('reads the clean files with no line skipped', () => {
    // Every file but a model's reply is written in PlantUML as it is
    // documented, so no line of it may be skipped as not understood.
    for (const e of ENTRIES) {
      if (/model-reply|messy/.test(e.path)) continue;
      const r = fromPlantUML(readText(`${CORPUS}/${e.path}`));
      const bad = r.warnings.filter(w =>
        ['invalid-line', 'unexpected-end', 'unclosed-block'].includes(w.code)
      );
      expect(bad, e.path).toEqual([]);
    }
  });
});
