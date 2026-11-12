import { describe, expect, it, vi } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { layoutDoc } from './layout-doc';
import { testSizes } from './test-sizes';

/* The sequence and radial layouts are loaded on demand, so in a page their
   files can fail to arrive. Here both fail to load, and layout must say so
   in its outcome instead of throwing. */
vi.mock('./sequence', () => {
  throw new Error('network down');
});
vi.mock('./radial', () => {
  throw new Error('network down');
});

function doc(d: Omit<DiagramDoc, 'version'>): DiagramDoc {
  return { version: 1, ...d };
}

describe('a layout loaded on demand that does not load', () => {
  it('ends a sequence diagram as a failed layout', async () => {
    const d = doc({
      kind: 'sequence',
      nodes: [
        { id: 'a', shape: 'lifeline' },
        { id: 'b', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
    });
    const out = await layoutDoc(d, testSizes(d));
    expect(out).toMatchObject({ ok: false, reason: 'failed' });
    expect(out.notes.map(n => n.code)).toEqual(['engine-failed']);
    expect(out.notes[0]?.message).toMatch(/^The sequence layout could not/);
  });

  it('ends a mind map as a failed layout', async () => {
    const d = doc({
      kind: 'mindmap',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const out = await layoutDoc(d, testSizes(d));
    expect(out).toMatchObject({ ok: false, reason: 'failed' });
    expect(out.notes.map(n => n.code)).toEqual(['engine-failed']);
    expect(out.notes[0]?.message).toMatch(/^The radial layout could not/);
  });

  it('still lays out a flowchart, which needs neither', async () => {
    const d = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const out = await layoutDoc(d, testSizes(d), { routes: 'elk' });
    expect(out).toMatchObject({ ok: true, method: 'layered' });
  });
});
