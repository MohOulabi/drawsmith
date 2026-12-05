/* A kind brings its own shapes: wherever the kind is given they are
   drawn as a host's shapes are, the host's winning over a kind's and the
   first kind's over a later one's. */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { registriesOf } from '../parts/resolve';
import { renderDiagram } from '../render';
import type { ShapeDefinition } from '../shapes/types';
import { defineKind } from './kind';
import { kindProblems } from './problems';
import { shapesWithKinds } from './shapes';

/** A shape of the given name whose outline says which it is by its width. */
function shapeOf(name: string, width = 120): ShapeDefinition {
  return {
    name,
    size: { w: width, h: 60 },
    outline: (w, h) => `M0,0 H${w} V${h} H0 Z`,
  };
}

const CARD = shapeOf('custom:card');
const CARDS = defineKind({ name: 'custom:cards', shapes: [CARD] });

const DOC = {
  version: 1 as const,
  kind: 'custom:cards',
  nodes: [{ id: 'a', label: 'A', shape: 'custom:card', x: 0, y: 0 }],
  edges: [],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('shapes a kind brings', () => {
  it('are drawn where the kind is given, with no shapes beside it', async () => {
    const r = await renderDiagram(DOC, { kinds: [CARDS] });
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.svg).toContain('data-drawsmith-shape="custom:card"');
    expect(r.warnings.map(w => w.code)).not.toContain('shape-not-drawn');
  });

  it('are not drawn without the kind', async () => {
    const r = await renderDiagram(DOC);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.warnings.map(w => w.code)).toContain('shape-not-drawn');
  });

  it('join the registry every consumer makes, after the host shapes', () => {
    const own = shapeOf('custom:own');
    const { shapes } = registriesOf({ shapes: [own], kinds: [CARDS] });
    expect(shapes.has('custom:card')).toBe(true);
    expect(shapes.names().slice(-2)).toEqual(['custom:own', 'custom:card']);
  });

  it('leave the host shape list as it is when no kind brings one', () => {
    const own = [shapeOf('custom:own')];
    expect(shapesWithKinds(own, [defineKind({ name: 'custom:x' })])).toBe(own);
    expect(shapesWithKinds(own, undefined)).toBe(own);
    // The same two lists give the same list, so a registry is made once.
    const kinds = [CARDS];
    expect(shapesWithKinds(own, kinds)).toBe(shapesWithKinds(own, kinds));
  });

  it("give way to the host's shape and to an earlier kind's, saying so once", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const host = shapeOf('custom:card', 200);
    const later = defineKind({
      name: 'custom:later',
      shapes: [shapeOf('custom:card', 300), shapeOf('custom:tag')],
    });
    const hostFirst = shapesWithKinds([host], [CARDS]);
    expect(hostFirst).toEqual([host]);
    const kindFirst = shapesWithKinds(undefined, [CARDS, later]);
    expect(kindFirst?.map(s => [s.name, s.size.w])).toEqual([
      ['custom:card', 120],
      ['custom:tag', 120],
    ]);
    expect(warn.mock.calls.map(c => String(c[0]))).toEqual([
      'drawsmith: custom:cards: its shape custom:card is not used, because the host gives a shape of that name first.',
      'drawsmith: custom:later: its shape custom:card is not used, because custom:cards gives a shape of that name first.',
    ]);
    shapesWithKinds(undefined, [
      CARDS,
      later,
      defineKind({ name: 'custom:y' }),
    ]);
    expect(warn).toHaveBeenCalledTimes(2);
    // The host giving the kind's own definitions too says nothing.
    expect(shapesWithKinds([CARD], [CARDS])).toEqual([CARD]);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('are checked as a shape list is, and a list with one that cannot be used fails', async () => {
    const bad = defineKind({
      name: 'custom:bad',
      shapes: [{ ...CARD, name: 'rect' }],
    });
    expect(kindProblems(bad)).toEqual([
      'shapes[0]: rect is a built-in shape; host shapes are named custom:<name>',
    ]);
    const r = await renderDiagram(DOC, { kinds: [bad] });
    expect(r.status).toBe('error');
    if (r.status !== 'error') return;
    expect(r.message).toContain('kinds[0]: shapes[0]: rect is a built-in');
  });
});
