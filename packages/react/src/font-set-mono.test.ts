// @vitest-environment happy-dom
import { createDiagramStore } from '@drawsmith/core/edit';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { createEditor } from '@drawsmith/dom/edit';
import { describe, expect, it, vi } from 'vitest';
import { drawDiagram } from './diagram/draw';
import { setUpSessions } from './test-session';

const sessions = setUpSessions();
const DOC = {
  version: 1 as const,
  nodes: [
    {
      id: 'code',
      label: 'const total = 42;',
      style: { font: 'mono', fontWeight: 400 as const },
    },
    {
      id: 'arabic',
      label: 'مجموع الطلب',
      style: { font: 'mono', fontWeight: 700 as const },
    },
  ],
  edges: [],
};

describe('the monospace set in the viewer and the editor', () => {
  it('measures mono labels from its tables in both, alike', async () => {
    const plain = await drawDiagram({ doc: DOC }, { worker: false });
    const viewer = await drawDiagram(
      { doc: DOC },
      { worker: false, fontSet: MONO_FONT_SET }
    );
    if (viewer?.status !== 'ok' || plain?.status !== 'ok')
      throw new Error('not drawn');
    expect(viewer.warnings).toEqual([]);
    expect(plain.warnings.map(w => w.code)).toContain('font-not-measured');
    const editor = createEditor(sessions.svg(), {
      store: createDiagramStore({ doc: DOC }),
      worker: false,
      fontSet: MONO_FONT_SET,
    });
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    sessions.runFrames();
    expect(editor.getWarnings()).toEqual([]);
    const sizes = (nodes: readonly { id: string; w: number; h: number }[]) =>
      nodes.map(n => [n.id, n.w, n.h]);
    expect(sizes(editor.getGeometry()?.nodes ?? [])).toEqual(
      sizes(viewer.geometry.nodes)
    );
    editor.destroy();
  });
});
