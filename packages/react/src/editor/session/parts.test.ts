// @vitest-environment happy-dom
/* A host's own shape and layout in the editing session: the first
   picture, the places written into the document, Auto layout, and the
   parts taken again in place. */

import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import {
  COLUMN,
  COLUMN_PLACES,
  HEX,
  HEX_PATH,
  PARTS_DOC,
} from '../../test-parts';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

function places(editor: EditorSession): [string, number, number][] {
  return (editor.getGeometry()?.nodes ?? []).map(n => [n.id, n.x, n.y]);
}

describe("a host's shape and layout in the editing session", () => {
  it('lay out the first picture and write its places', async () => {
    const { store, editor } = await s.open(PARTS_DOC, {
      shapes: [HEX],
      layouts: [COLUMN],
    });
    expect(places(editor)).toEqual(COLUMN_PLACES);
    expect(JSON.stringify(editor.getScene())).toContain(HEX_PATH);
    // Laid out by the host, so editable, and its places kept.
    await vi.waitFor(() =>
      expect(store.getState().doc.nodes.map(n => [n.id, n.x, n.y])).toEqual(
        COLUMN_PLACES
      )
    );
    expect(editor.getWarnings()).toEqual([]);
  });

  it('lay the whole diagram out again for Auto layout', async () => {
    // Placed by hand, apart from where the host's layout puts them.
    const placed: DiagramDoc = {
      ...PARTS_DOC,
      nodes: PARTS_DOC.nodes.map((n, i) => ({ ...n, x: 400 * i, y: 40 })),
    };
    const { store, editor } = await s.open(placed, {
      shapes: [HEX],
      layouts: [COLUMN],
    });
    expect(places(editor)).toEqual([
      ['a', 0, 40],
      ['b', 400, 40],
    ]);
    expect(editor.perform({ type: 'command', name: 'autoLayout' })).toBe(true);
    await vi.waitFor(() => expect(editor.isBusy()).toBe(false));
    await vi.waitFor(() => expect(places(editor)).toEqual(COLUMN_PLACES));
    expect(store.getState().doc.nodes.map(n => [n.id, n.x, n.y])).toEqual(
      COLUMN_PLACES
    );
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('are taken again in place, and a list it cannot use changes nothing', async () => {
    const { editor } = await s.open(PARTS_DOC);
    expect(JSON.stringify(editor.getScene())).not.toContain(HEX_PATH);
    editor.setDefinitions({ shapes: [HEX] });
    await vi.waitFor(() =>
      expect(JSON.stringify(editor.getScene())).toContain(HEX_PATH)
    );
    expect(editor.shapes.has('custom:hex')).toBe(true);
    expect(() => editor.setDefinitions({ shapes: [HEX, HEX] })).toThrow(
      'shapes[1]: custom:hex appears twice'
    );
    expect(editor.shapes.has('custom:hex')).toBe(true);
    const rules = [{ name: 'custom:none', check: () => [] }];
    editor.setDefinitions({ rules });
    expect(editor.rules).toBe(rules);
  });
});
