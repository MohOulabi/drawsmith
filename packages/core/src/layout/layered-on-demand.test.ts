import { describe, expect, it, vi } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { layoutDoc } from './layout-doc';
import { testSizes } from './test-sizes';

/* The layered layout is loaded on demand, so in a page its file can fail
   to arrive. Layout must then say so in its outcome instead of throwing,
   and a document with positions, which never needs it, must still draw. */
vi.mock('./layered', () => {
  throw new Error('network down');
});

function doc(d: Omit<DiagramDoc, 'version'>): DiagramDoc {
  return { version: 1, ...d };
}

describe('the layered layout, when it does not load', () => {
  it('ends a flowchart as a failed layout', async () => {
    const d = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const out = await layoutDoc(d, testSizes(d), { routes: 'elk' });
    expect(out).toMatchObject({ ok: false, reason: 'failed' });
    expect(out.notes.map(n => n.code)).toEqual(['engine-failed']);
    expect(out.notes[0]?.message).toMatch(/^The layered layout could not/);
  });

  it('still draws a document whose nodes all have positions', async () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 200, y: 0 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const out = await layoutDoc(d, testSizes(d));
    expect(out).toMatchObject({ ok: true, method: 'positions' });
  });
});
