// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import type { Scene, SceneItem, SceneTransform } from '@drawsmith/core/svg';
import { describe, expect, it } from 'vitest';
import { itemShift } from './picture';
import { setUpSessions } from './test-session';

const sessions = setUpSessions();

/* Every node gets a mark of its own (a dot at its top-left corner) and
   every frame title an underline: drawn inside their items, so an item
   built without the transform has none. */
const MARKED: SceneTransform = scene => ({
  ...scene,
  items: scene.items.map(
    (item): SceneItem =>
      item.part === 'node' || item.part === 'frame-title'
        ? {
            ...item,
            elements: [
              ...item.elements,
              {
                type: 'path',
                d: 'M0 0 h1',
                fill: 'none',
                stroke: 'red',
                strokeWidth: 0.7,
              },
            ],
          }
        : item
  ),
});

function marked(item: SceneItem): boolean {
  const base = itemShift(item)?.base ?? item;
  return base.elements.some(e => e.type === 'path' && e.strokeWidth === 0.7);
}

/** Items of nodes and frame titles drawn without the transform. */
function unmarked(scene: Scene | null): string[] {
  return (scene?.items ?? [])
    .filter(i => i.part === 'node' || i.part === 'frame-title')
    .filter(i => !marked(i))
    .map(i => `${i.part}:${i.id}`);
}

function grid(count: number, columns: number): DiagramDoc {
  const nodes: DiagramDoc['nodes'] = [];
  const edges: DiagramDoc['edges'] = [];
  for (let i = 0; i < count; i++) {
    nodes.push({
      id: `n${i}`,
      label: `Node ${i}`,
      x: (i % columns) * 180,
      y: Math.floor(i / columns) * 100,
      ...(i < 4 ? { group: 'g' } : {}),
    });
    if (i > 0 && i % columns !== 0)
      edges.push({ id: `e${i}`, from: `n${i - 1}`, to: `n${i}` });
  }
  return { version: 1, groups: [{ id: 'g', label: 'Frame' }], nodes, edges };
}

describe('a scene transform while editing', () => {
  it('is on every item built again while a node is dragged', async () => {
    const { editor } = await sessions.open(grid(12, 4), {
      transformScene: MARKED,
    });
    expect(unmarked(editor.getScene())).toEqual([]);
    const box = editor.getGeometry()?.nodes.find(n => n.id === 'n1');
    if (!box) throw new Error('no box');
    const from = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const svg = sessions.svg();
    sessions.pointer(editor, svg, 'pointerdown', from);
    for (let i = 1; i <= 6; i++) {
      sessions.pointer(editor, window, 'pointermove', {
        x: from.x + 15 * i,
        y: from.y + 9 * i,
      });
      sessions.runFrames();
      expect(unmarked(editor.getScene())).toEqual([]);
    }
    sessions.pointer(editor, window, 'pointerup', {
      x: from.x + 90,
      y: from.y + 54,
    });
    sessions.runFrames();
    expect(unmarked(editor.getScene())).toEqual([]);
  });

  it('is on items carried by a transform in a large diagram, and after they are built again', async () => {
    // Over 1,500 items, so what only moves is carried, not built again.
    const { editor, store } = await sessions.open(grid(800, 40), {
      transformScene: MARKED,
    });
    expect(editor.getScene()?.items.length).toBeGreaterThan(1500);
    store.select(['n0', 'n1', 'n2', 'n3']);
    const svg = sessions.svg();
    sessions.pointer(editor, svg, 'pointerdown', { x: 60, y: 25 });
    let carried = 0;
    for (let i = 1; i <= 5; i++) {
      sessions.pointer(editor, window, 'pointermove', {
        x: 60 + 40 * i,
        y: 25 + 80 * i,
      });
      sessions.runFrames();
      const scene = editor.getScene();
      carried = Math.max(
        carried,
        scene?.items.filter(item => itemShift(item)).length ?? 0
      );
      expect(unmarked(scene)).toEqual([]);
    }
    expect(carried).toBeGreaterThan(0);
    sessions.pointer(editor, window, 'pointerup', { x: 260, y: 425 });
    sessions.runFrames();
    expect(unmarked(editor.getScene())).toEqual([]);
    sessions.runFrames();
    expect(unmarked(editor.getScene())).toEqual([]);
  });

  it('changes on a live session, from where everything is', async () => {
    const { editor, store } = await sessions.open(grid(12, 4));
    store.select(['n2']);
    const geometry = editor.getGeometry();
    expect(unmarked(editor.getScene()).length).toBeGreaterThan(0);
    editor.setSceneTransform(MARKED);
    expect(unmarked(editor.getScene())).toEqual([]);
    expect(editor.getGeometry()).toEqual(geometry);
    expect(store.getState().selection).toEqual(['n2']);
    editor.setSceneTransform(undefined);
    expect(unmarked(editor.getScene()).length).toBeGreaterThan(0);
  });
});
