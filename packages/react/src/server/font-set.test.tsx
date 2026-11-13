// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { drawDiagram } from '../diagram/draw';
import { inputFingerprint } from '../diagram/input-key';
import { fustatSet } from '../test-fustat';
import { FUSTAT_DOC, faceNotes, sizesOf } from '../test-fustat-doc';
import { prepareDiagram } from './server';

// Building Fustat's tables shapes every pair of its letters with HarfBuzz.
const BUILD = 120_000;

describe('a font set on a server', () => {
  it(
    'draws as the viewer does, says what the viewer says, and sends its keys',
    async () => {
      const fontSet = fustatSet({ mono: 'Fustat Variable' });
      const viewer = await drawDiagram(
        { doc: FUSTAT_DOC },
        { worker: false, fontSet }
      );
      const server = await prepareDiagram({ doc: FUSTAT_DOC }, { fontSet });
      const plain = await drawDiagram({ doc: FUSTAT_DOC }, { worker: false });
      if (
        viewer?.status !== 'ok' ||
        server.status !== 'ok' ||
        plain?.status !== 'ok'
      )
        throw new Error('not drawn');
      const drawn = sizesOf(viewer.geometry.nodes);
      expect(sizesOf(server.geometry.nodes)).toEqual(drawn);
      const w = (id: string, from = drawn) => from.find(n => n.id === id)?.w;
      const before = sizesOf(plain.geometry.nodes);
      expect(w('f')).not.toBe(w('f', before));
      expect(w('m')).toBe(w('f'));
      expect(w('d')).toBe(w('d', before));
      expect(faceNotes(viewer.warnings)).toEqual(['f', 'b']);
      expect(faceNotes(server.warnings)).toEqual(['f', 'b']);
      // the page gets the key's family in its scoped stack
      expect(server.themeCss?.css).toContain(
        "--drawsmith-font-mono:'Fustat Variable',"
      );
      // and hydrates only with the same set
      expect(server.key).toBe(
        inputFingerprint(undefined, FUSTAT_DOC, undefined, undefined, fontSet)
      );
      expect(server.key).not.toBe(inputFingerprint(undefined, FUSTAT_DOC));
    },
    BUILD
  );
});
