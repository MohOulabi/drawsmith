/* A host's kind in the format and in the drawing: a document may name
   it, it is laid out by the kind's layout as a whole document and as a
   region beside other things, and a document whose kind was not given
   opens, draws as a plain one and is kept as it is. */

import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import { contextFor } from '../commands/model';
import { layoutDoc } from '../layout/layout-doc';
import { mindMap } from '../layout/radial/test-maps';
import { testSizes } from '../layout/test-sizes';
import { editingOf, modelOf, placesByHand } from '../model/editing';
import { laidOutAs, layoutOf } from '../model/layout-of';
import { seatsMembers } from '../model/region';
import type { DiagramDoc } from '../model/types';
import type { LayoutEngine } from '../parts/layouts';
import { prepareRender, renderDiagram } from '../render';
import { validateDoc } from '../schema';
import { defineKind } from './kind';
import { EVENT_GAP, TIMELINE, timelineDoc } from './test-timeline';

const HOST = { kinds: [TIMELINE] };

async function laid(doc: DiagramDoc, options: Parameters<typeof layoutDoc>[2]) {
  const out = await layoutDoc(doc, testSizes(doc), options);
  if (!out.ok) throw new Error(`not laid out: ${out.notes[0]?.message}`);
  return out;
}

function places(out: Awaited<ReturnType<typeof laid>>) {
  return out.geometry.nodes.map(n => [n.id, n.x, n.y]);
}

/** Two boxes on a free canvas beside a timeline held by a group. */
function canvasWithTimeline(): DiagramDoc {
  const events = timelineDoc();
  return {
    version: 1,
    nodes: [
      { id: 'note', label: 'Note', x: 0, y: 0, w: 100, h: 40 },
      { id: 'other', label: 'Other', x: 0, y: 100, w: 100, h: 40 },
      ...events.nodes.map(n => ({ ...n, group: 'line' })),
    ],
    edges: [{ id: 'link', from: 'note', to: 'other' }, ...events.edges],
    groups: [
      {
        id: 'line',
        frame: false,
        x: 400,
        y: 300,
        layout: { name: 'custom:timeline' },
      },
    ],
  };
}

describe('the format', () => {
  it('holds a kind of the host’s own', () => {
    const doc = timelineDoc();
    expect(validateDoc(doc).ok).toBe(true);
    const read = coerceDoc(JSON.parse(JSON.stringify(doc)));
    expect(read.notes).toEqual([]);
    expect(read.doc).toEqual(doc);
  });

  it('refuses a name that is neither built in nor custom:<name>', () => {
    const out = validateDoc({ ...timelineDoc(), kind: 'timeline' });
    expect(out.ok).toBe(false);
    expect(!out.ok && out.issues).toEqual([
      expect.objectContaining({ path: 'kind', code: 'invalid-kind' }),
    ]);
  });

  it('keeps a name it cannot read under meta, and reads the document as free', () => {
    const read = coerceDoc({ ...timelineDoc(), kind: 'gantt' });
    expect(read.doc.kind).toBeUndefined();
    expect(read.doc.meta).toEqual({ $drawsmith: { kind: 'gantt' } });
  });
});

describe('a whole document of a kind', () => {
  it('is laid out by the kind’s layout, under the kind’s name', async () => {
    const out = await laid(timelineDoc(), HOST);
    expect(out.method).toBe('custom:timeline');
    expect(places(out)).toEqual([
      ['founded', 0, 0],
      ['launch', EVENT_GAP, 0],
      ['today', EVENT_GAP * 2, 0],
    ]);
    expect(out.notes).toEqual([]);
  });

  it('reads the direction from the document', async () => {
    const out = await laid(timelineDoc({ direction: 'RL' }), HOST);
    expect(places(out).map(p => p[1])).toEqual([0, -EVENT_GAP, -EVENT_GAP * 2]);
  });

  it('is drawn by the render entry', async () => {
    expect((await renderDiagram(timelineDoc(), HOST)).status).toBe('ok');
    const r = await prepareRender(timelineDoc(), HOST);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.geometry.nodes.map(n => n.x)).toEqual([
      0,
      EVENT_GAP,
      EVENT_GAP * 2,
    ]);
    expect(r.warnings).toEqual([]);
  });

  it('is the layout every step reads', () => {
    const doc = timelineDoc();
    expect(layoutOf(doc, HOST)).toBe('custom:timeline');
    expect(layoutOf(doc)).toBe('layered');
    const read = laidOutAs(doc, HOST);
    expect(read).toEqual({ ...doc, layout: 'custom:timeline' });
    expect(laidOutAs(doc, HOST)).toBe(read);
    expect(doc.layout).toBeUndefined();
  });

  it('fails the drawing when the list of kinds cannot be used', async () => {
    const out = await renderDiagram(timelineDoc(), {
      kinds: [{ name: 'timeline' }],
    });
    expect(out.status).toBe('error');
    expect(out.status === 'error' && out.message).toContain(
      'kinds[0]: the name "timeline"'
    );
  });
});

describe('a kind against the document’s layout', () => {
  it('wins when it has a layout, with one note', async () => {
    const doc = timelineDoc({ layout: 'tree' });
    expect(layoutOf(doc, HOST)).toBe('custom:timeline');
    const out = await laid(doc, HOST);
    expect(out.method).toBe('custom:timeline');
    expect(out.notes.map(n => n.code)).toEqual(['layout-ignored']);
  });

  it('wins over the host’s default layout, with no note', async () => {
    const out = await laid(timelineDoc(), { ...HOST, defaultLayout: 'tree' });
    expect(out.method).toBe('custom:timeline');
    expect(out.notes).toEqual([]);
  });

  it('leaves the layout to the document when it has none of its own', async () => {
    const plain = defineKind({ name: 'custom:plain' });
    const host = { kinds: [plain] };
    const doc = timelineDoc({ kind: 'custom:plain', layout: 'tree' });
    expect(layoutOf(doc, host)).toBe('tree');
    expect(layoutOf({ ...doc, layout: undefined }, host)).toBe('layered');
    const out = await laid(doc, host);
    expect(out.method).toBe('tree');
    expect(out.notes).toEqual([]);
  });

  it('is read as free by a default layout given kind by kind', () => {
    const plain = defineKind({ name: 'custom:plain' });
    const doc = timelineDoc({ kind: 'custom:plain' });
    const host = { kinds: [plain], defaultLayout: { free: 'tree' } as const };
    expect(layoutOf(doc, host)).toBe('tree');
    expect(layoutOf(doc, { defaultLayout: host.defaultLayout })).toBe('tree');
  });
});

describe('a kind that names a built-in layout', () => {
  const MAP = defineKind({ name: 'custom:map', layout: 'radial' });

  it('draws byte for byte what that layout draws', async () => {
    const map = mindMap(24);
    const builtIn = await renderDiagram({
      ...map,
      kind: 'free',
      layout: 'radial',
    });
    const mine = await renderDiagram(
      { ...map, kind: 'custom:map', layout: undefined },
      { kinds: [MAP] }
    );
    expect(mine.status).toBe('ok');
    // Only the words differ: the picture is titled by the kind's name, and
    // its ids are made from them.
    const drawn = (svg: string | false) =>
      typeof svg === 'string'
        ? svg
            .replace(/<(title|desc)\b[\s\S]*?<\/\1>/g, '')
            .replace(/drawsmith-[0-9a-f]{8}/g, 'drawsmith-id')
        : svg;
    expect(drawn(mine.status === 'ok' && mine.svg)).toBe(
      drawn(builtIn.status === 'ok' && builtIn.svg)
    );
    expect(mine.status === 'ok' && mine.description.title).toBe('Map');
  });

  it('is edited as that layout is, unless the kind says otherwise', () => {
    const doc = { ...mindMap(6), kind: 'custom:map' as const };
    expect(editingOf(doc, null, { kinds: [MAP] })).toEqual({
      byPosition: false,
      bySize: false,
      model: 'custom:map',
      drawnAs: 'mindmap',
      bends: false,
      ends: false,
    });
    const loose = defineKind({
      extends: MAP,
      name: 'custom:map',
      editing: { ends: true },
    });
    expect(editingOf(doc, null, { kinds: [loose] }).ends).toBe(true);
  });
});

describe('a region of a kind', () => {
  it('is laid out by the kind’s layout, where the group stands', async () => {
    const doc = canvasWithTimeline();
    const out = await laid(doc, HOST);
    expect(places(out)).toEqual([
      ['note', 0, 0],
      ['other', 0, 100],
      ['founded', 400, 300],
      ['launch', 400 + EVENT_GAP, 300],
      ['today', 400 + EVENT_GAP * 2, 300],
    ]);
    expect(out.geometry.regions).toEqual([
      expect.objectContaining({ id: 'line', origin: { x: 400, y: 300 } }),
    ]);
    expect(out.notes).toEqual([]);
  });

  it('goes from the rule to the kind to a built-in engine', async () => {
    const steps = defineKind({ name: 'custom:steps', layout: 'tree' });
    const doc = canvasWithTimeline();
    const groups = (doc.groups ?? []).map(g => ({
      ...g,
      layout: { name: 'custom:steps' as const },
    }));
    const mine = await laid({ ...doc, groups }, { kinds: [steps] });
    // The region's members as a document of their own, laid out as a
    // tree: the kind's region is that drawing, moved to where it stands.
    const alone = await laid(
      { ...timelineDoc(), kind: 'free', layout: 'tree' },
      {}
    );
    expect(places(mine).slice(2)).toEqual(
      alone.geometry.nodes.map(n => [n.id, 400 + n.x, 300 + n.y])
    );
    expect(alone.method).toBe('tree');
    expect(mine.notes).toEqual([]);
  });

  it('prefers a kind to a layout of the same name', async () => {
    const column: LayoutEngine = {
      name: 'custom:timeline',
      run: async d => ({
        doc: {
          ...d,
          nodes: d.nodes.map((n, i) => ({ ...n, x: 0, y: i * 90 })),
        },
      }),
    };
    const out = await laid(timelineDoc(), { ...HOST, layouts: [column] });
    expect(places(out).map(p => p[2])).toEqual([0, 0, 0]);
  });

  it('seats its members, as every rule of a host’s does', () => {
    expect(seatsMembers('custom:timeline')).toBe(true);
  });
});

describe('how a kind is edited', () => {
  it('is what the kind says, with the kind’s name as the model', () => {
    const doc = timelineDoc();
    expect(editingOf(doc, null, HOST)).toEqual({
      byPosition: false,
      bySize: false,
      model: 'custom:timeline',
      drawnAs: null,
      bends: false,
      ends: true,
    });
    expect(modelOf(doc, ['launch'], HOST)).toBe('custom:timeline');
    expect(placesByHand(doc, HOST)).toBe(false);
  });

  it('is asked of the region that holds an element', () => {
    const doc = canvasWithTimeline();
    expect(editingOf(doc, 'launch', HOST).byPosition).toBe(false);
    expect(editingOf(doc, 'launch', HOST).model).toBe('custom:timeline');
    expect(editingOf(doc, 'e1', HOST).bends).toBe(false);
    expect(editingOf(doc, 'note', HOST)).toEqual({
      byPosition: true,
      bySize: true,
      model: null,
      drawnAs: null,
      bends: true,
      ends: true,
    });
    expect(modelOf(doc, ['launch', 'note'], HOST)).toBeNull();
  });

  it('reaches a command through its context', () => {
    const ctx = contextFor(timelineDoc(), HOST);
    expect(editingOf(ctx.doc, null, ctx).byPosition).toBe(false);
  });

  it('is a plain diagram’s for a kind that says nothing', () => {
    const plain = defineKind({ name: 'custom:plain' });
    const doc = timelineDoc({ kind: 'custom:plain' });
    expect(editingOf(doc, null, { kinds: [plain] })).toEqual({
      byPosition: true,
      bySize: true,
      model: 'custom:plain',
      drawnAs: null,
      bends: true,
      ends: true,
    });
  });
});

describe('a document whose kind was not given', () => {
  it('opens, draws as a plain diagram and is kept as it is', async () => {
    const doc = timelineDoc();
    const before = JSON.stringify(doc);
    const read = coerceDoc(JSON.parse(before)).doc;
    const mine = await renderDiagram(read);
    const plain = await renderDiagram({ ...read, kind: 'free' });
    expect(mine.status).toBe('ok');
    if (mine.status !== 'ok' || plain.status !== 'ok') return;
    expect(mine.svg).toBe(plain.svg);
    expect(mine.warnings.map(w => w.code)).toEqual(['kind-not-known']);
    // Nothing was written into it, so it saves as it was read.
    expect(JSON.stringify(read)).toBe(before);
    expect(JSON.stringify(mine.doc)).toBe(before);
  });

  it('is laid out by its own layout, and edited as a plain diagram is', async () => {
    const doc = timelineDoc({ layout: 'tree' });
    expect(layoutOf(doc)).toBe('tree');
    expect(layoutOf(doc, { kinds: [] })).toBe('tree');
    const out = await laid(doc, {});
    expect(out.method).toBe('tree');
    expect(out.notes.map(n => n.code)).toEqual(['kind-not-known']);
    expect(editingOf(doc, null)).toEqual({
      byPosition: true,
      bySize: true,
      model: null,
      drawnAs: null,
      bends: true,
      ends: true,
    });
  });

  it('gives a region of that kind the note a missing layout gets', async () => {
    const out = await laid(canvasWithTimeline(), {});
    expect(out.notes.map(n => n.code)).toEqual(['custom-layout-missing']);
  });
});
