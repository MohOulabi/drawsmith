// @vitest-environment happy-dom
import { createDiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { drawDiagram } from '../../diagram/draw';
import { fustatSet } from '../../test-fustat';
import { FUSTAT_DOC, faceNotes, sizesOf } from '../../test-fustat-doc';
import { createEditor } from './session';
import { setUpSessions } from './test-session';

const sessions = setUpSessions();

// Building Fustat's tables shapes every pair of its letters with HarfBuzz.
const BUILD = 120_000;

describe('a font set in the editor', () => {
  it(
    'gives the viewer’s node sizes and warnings',
    async () => {
      const fontSet = fustatSet({ mono: 'Fustat Variable' });
      const viewer = await drawDiagram(
        { doc: FUSTAT_DOC },
        { worker: false, fontSet }
      );
      const editor = createEditor(sessions.svg(), {
        store: createDiagramStore({ doc: FUSTAT_DOC }),
        worker: false,
        fontSet,
      });
      await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
      sessions.runFrames();
      if (viewer?.status !== 'ok') throw new Error('not drawn');
      expect(sizesOf(editor.getGeometry()?.nodes ?? [])).toEqual(
        sizesOf(viewer.geometry.nodes)
      );
      expect(faceNotes(editor.getWarnings())).toEqual(['f', 'b']);
      expect(editor.fontSet).toBe(fontSet);
      expect(editor.theme?.fonts.mono.startsWith("'Fustat Variable', ")).toBe(
        true
      );
      editor.destroy();
    },
    BUILD
  );

  it(
    'draws again with a new set, and its warnings follow',
    async () => {
      const editor = createEditor(sessions.svg(), {
        store: createDiagramStore({ doc: FUSTAT_DOC }),
        worker: false,
      });
      await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
      const width = () =>
        editor.getGeometry()?.nodes.find(n => n.id === 'f')?.w;
      const before = width();
      expect(editor.getWarnings().map(n => n.code)).toContain(
        'font-not-measured'
      );
      editor.setFontSet(fustatSet());
      await vi.waitFor(() => expect(width()).not.toBe(before));
      // only the mono key, which this set does not give, is left unmeasured
      expect(
        editor
          .getWarnings()
          .filter(n => n.code === 'font-not-measured')
          .map(n => n.id)
      ).toEqual(['m']);
      expect(faceNotes(editor.getWarnings())).toEqual(['f', 'b']);
      editor.destroy();
    },
    BUILD
  );
});
