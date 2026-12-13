import { createDiagramStore } from '@drawsmith/core/edit';
import { renderDiagram } from '@drawsmith/core/render';
import { expect, it } from 'vitest';
import { garden } from './garden';
import { METRO, mapLook, network } from './metro';
import { MILESTONES, TIMELINE, timelineLook } from './milestones';
import { notesAt, SEQUENCER, sequence } from './sequencer';

it('keeps the branch structure when a label changes', async () => {
  const { doc, transformScene } = garden();
  const store = createDiagramStore({ doc });
  store.apply([{ op: 'update', id: 'root', set: { label: 'Build' } }]);
  const changed = store.getState().doc;
  expect(changed.edges).toEqual(doc.edges);
  const result = await renderDiagram(changed, { transformScene });
  expect(result.status).toBe('ok');
  if (result.status === 'ok') {
    expect(result.svg).toContain('>Build</text>');
    expect(result.svg).toContain('linearGradient');
    expect(result.width).toBe(1800);
  }
});

it('plays only the lit pads and keeps the edit undoable', () => {
  const store = createDiagramStore({ doc: sequence(), kinds: [SEQUENCER] });
  const notes = () => notesAt(store.getState().doc, 0);
  expect(notes()).toEqual([0, 3]);
  store.apply([
    {
      op: 'update',
      id: 'pad-3-0',
      set: { meta: { lane: 3, step: 0, lit: false } },
    },
  ]);
  expect(notes()).toEqual([0]);
  store.undo();
  expect(notes()).toEqual([0, 3]);
});

it('shares a station wherever two lines cross', async () => {
  const doc = network();
  expect(doc.nodes.filter(n => n.id === 'Central')).toHaveLength(1);
  const lines = doc.edges
    .filter(e => e.from === 'Central' || e.to === 'Central')
    .map(e => e.meta?.line);
  expect(new Set(lines)).toEqual(new Set([0, 1]));
  const result = await renderDiagram(doc, {
    kinds: [METRO],
    transformScene: mapLook(0),
  });
  expect(result.status).toBe('ok');
  if (result.status === 'ok') expect(result.svg).toContain('opacity="0.11"');
});

it('draws four tasks joined by three edges', async () => {
  const result = await renderDiagram(TIMELINE, {
    kinds: [MILESTONES],
    transformScene: timelineLook(2),
  });
  expect(result.status).toBe('ok');
  if (result.status === 'ok') {
    expect(result.svg.match(/data-drawsmith-part="edge"/g)).toHaveLength(3);
    expect(result.svg.match(/WEEK 0/g)).toHaveLength(4);
  }
});
