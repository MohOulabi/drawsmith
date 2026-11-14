// @vitest-environment node
/* A host's own shape and layout, drawn on a server: `prepareDiagram`,
   `ServerDiagram` and `StaticDiagram`. They are drawn with here and never
   sent: a prepared drawing carries the scene, not the definitions. */

import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { inputFingerprint } from '../diagram/input-key';
import { COLUMN, COLUMN_PLACES, HEX, HEX_PATH, PARTS_DOC } from '../test-parts';
import { prepareDiagram, ServerDiagram, StaticDiagram } from './server';

const PARTS = { shapes: [HEX], layouts: [COLUMN] };

describe("a host's shape and layout on a server", () => {
  it('are drawn by prepareDiagram, and left out of the fingerprint', async () => {
    const p = await prepareDiagram({ doc: PARTS_DOC }, PARTS);
    expect(p.status).toBe('ok');
    if (p.status !== 'ok') return;
    expect(p.geometry.nodes.map(n => [n.id, n.x, n.y])).toEqual(COLUMN_PLACES);
    expect(JSON.stringify(p.scene)).toContain(HEX_PATH);
    expect(p.key).toBe(inputFingerprint(undefined, PARTS_DOC));
  });

  it('are drawn by ServerDiagram and not sent to the browser', async () => {
    const element = await ServerDiagram({ doc: PARTS_DOC, ...PARTS });
    const props = element.props as Record<string, unknown>;
    expect(props.shapes).toBeUndefined();
    expect(props.layouts).toBeUndefined();
    const html = renderToString(element);
    expect(html).toContain(HEX_PATH);
    expect(html).toContain('transform="translate(0 150)"');
  });

  it('are drawn by StaticDiagram', async () => {
    const html = renderToString(
      await StaticDiagram({ doc: PARTS_DOC, ...PARTS })
    );
    expect(html).toContain(HEX_PATH);
    expect(html).toContain('transform="translate(0 150)"');
  });
});
