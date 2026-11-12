import { describe, expect, it } from 'vitest';
import { type DiagramReady, drawDiagram } from './draw';
import { type Drawing, planTransition } from './transition';

async function draw(source: string, previous?: Drawing): Promise<Drawing> {
  const r = (await drawDiagram(
    { source },
    {
      worker: false,
      ...(previous ? { previous: previous.geometry, streaming: true } : {}),
    }
  )) as DiagramReady;
  return { scene: r.scene, geometry: r.geometry };
}

const START = 'flowchart LR\n  a[Start] --> b[Check]\n  b --> c[Done]\n';

describe('planTransition', () => {
  it('animates nothing without a drawing before', async () => {
    const next = await draw(START);
    const plan = planTransition(null, next);
    expect(plan.scene).toBe(next.scene);
    expect(plan.before).toBeNull();
    expect(plan.moves.size + plan.fresh.size + plan.leaving.size).toBe(0);
  });

  it('keeps the records of items that did not change, and fades in new ones', async () => {
    const before = await draw(START);
    const next = await draw(`${START}  b --> d[Retry]\n`, before);
    const plan = planTransition(before, next);
    const old = new Set(before.scene.items);
    const a = plan.scene.items.find(i => i.kind === 'node' && i.id === 'a');
    expect(a && old.has(a)).toBe(true);
    expect(plan.fresh.has('node:node:d')).toBe(true);
    expect(plan.large).toBe(false);
    // The scene drawn is the new one, item for item.
    expect(JSON.stringify(plan.scene)).toBe(JSON.stringify(next.scene));
  });

  it('carries moved nodes from where they were, and cross-fades lines in a large rearrangement', async () => {
    const before = await draw(START);
    const next = await draw(START.replace('flowchart LR', 'flowchart TD'));
    const plan = planTransition(before, next);
    expect(plan.large).toBe(true);
    const c = plan.moves.get('node:node:c');
    const from = before.geometry.nodes.find(n => n.id === 'c');
    const to = next.geometry.nodes.find(n => n.id === 'c');
    if (!c || !from || !to) throw new Error('expected c to move');
    expect(to.x * c.a + c.e).toBeCloseTo(from.x, 6);
    expect(to.y * c.d + c.f).toBeCloseTo(from.y, 6);
    expect(plan.redrawn.size).toBeGreaterThan(0);
    expect(plan.leaving.size).toBe(plan.redrawn.size);
  });

  it('does nothing when the new drawing is the same', async () => {
    const before = await draw(START);
    const again = await draw(START);
    const plan = planTransition(before, again);
    expect(plan.scene).toBe(before.scene);
    expect(plan.moves.size + plan.fresh.size + plan.leaving.size).toBe(0);
  });

  it('treats a mostly different diagram as a new one', async () => {
    const before = await draw(START);
    const other = await draw('flowchart LR\n  x --> y --> z\n  z --> w\n');
    const plan = planTransition(before, other);
    expect(plan.before).toBeNull();
    expect(plan.scene).toBe(other.scene);
  });
});
