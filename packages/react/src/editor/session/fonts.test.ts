// @vitest-environment happy-dom
import { type DiagramDoc, defaultShapeRegistry } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { measure } from '@drawsmith/core/svg';
import { createTableMeasurer, type FaceData } from '@drawsmith/core/text';
import { INTER_ARABIC_400_ITALIC } from '@drawsmith/core/text/faces/400-italic';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it, vi } from 'vitest';
import { createEditor } from './session';
import { setUpSessions } from './test-session';

const sessions = setUpSessions();

/** The bundled italic's tables under a family name of their own, standing
 *  in for a host's second font. */
const SLANTED: FaceData = {
  ...INTER_ARABIC_400_ITALIC,
  family: 'Slanted Face',
  weight: 500,
  italic: false,
};

const LABEL = 'Payment service, wide labels and many more words';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'plain', label: LABEL },
    { id: 'slanted', label: LABEL, style: { font: 'Slanted Face' } },
  ],
  edges: [],
};

describe('a measurer given to the editor', () => {
  it('measures the blocks that name its second family with that face', async () => {
    const measurer = createTableMeasurer([...DEFAULT_FACES, SLANTED]);
    const store = createDiagramStore({ doc: DOC });
    const editor = createEditor(sessions.svg(), {
      store,
      worker: false,
      measurer,
    });
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    sessions.runFrames();
    const widths = (editor.getGeometry()?.nodes ?? []).map(n => n.w);
    const expected = measure(DOC, {
      shapes: defaultShapeRegistry,
      measurer,
    }).sizes.nodes.map(n => n.w);
    const upright = measure(DOC, {
      shapes: defaultShapeRegistry,
      measurer: createTableMeasurer(DEFAULT_FACES),
    }).sizes.nodes.map(n => n.w);
    expect(widths).toEqual(expected);
    expect(expected[0]).toBe(upright[0]);
    expect(expected[1]).not.toBe(upright[1]);
    const families = (editor.getScene()?.items ?? [])
      .filter(item => item.part === 'node')
      .map(item => JSON.stringify(item).match(/"fontFamily":"([^"]*)"/)?.[1]);
    expect(families).toEqual([undefined, 'Slanted Face']);
    editor.destroy();
  });
});
