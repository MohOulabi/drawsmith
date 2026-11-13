// @vitest-environment happy-dom
import { createDiagramStore } from '@drawsmith/core/edit';
import { INTER_ARABIC_400_ITALIC } from '@drawsmith/core/text/faces/400-italic';
import { describe, expect, it, vi } from 'vitest';
import { drawDiagram } from './diagram/draw';
import { createEditor } from './editor/session/session';
import { setUpSessions } from './editor/session/test-session';

// Counts the loads of the font set's entry: its factory runs the first
// time anything imports it.
const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock('@drawsmith/core/font-set', async original => {
  loads.count++;
  return await original();
});

const sessions = setUpSessions();
const DOC = {
  version: 1 as const,
  nodes: [{ id: 'a', label: 'Plain' }],
  edges: [],
};

describe('a page with no font set', () => {
  it('never loads the font set’s code, in the viewer or the editor', async () => {
    const drawn = await drawDiagram({ doc: DOC }, { worker: false });
    expect(drawn?.status).toBe('ok');
    const editor = createEditor(sessions.svg(), {
      store: createDiagramStore({ doc: DOC }),
      worker: false,
    });
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    editor.destroy();
    expect(loads.count).toBe(0);
    // and loads it once one is given
    const { createFontSet } = await import('@drawsmith/core/font-set');
    const fontSet = createFontSet({
      faces: [
        {
          face: { ...INTER_ARABIC_400_ITALIC, family: 'Second', italic: false },
        },
      ],
    });
    const withSet = await drawDiagram({ doc: DOC }, { worker: false, fontSet });
    expect(withSet?.status).toBe('ok');
    expect(loads.count).toBe(1);
  });
});
