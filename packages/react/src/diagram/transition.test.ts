import { describe, expect, it } from 'vitest';
import { type DiagramReady, drawDiagram } from './draw';
import { type Drawing, itemKey, planTransition } from './transition';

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

  it('draws a box that grew round where it was at once, without sliding it', async () => {
    const head =
      'sequenceDiagram\n  participant A\n  participant B\n  participant C\n  B->>C: one\n  loop again\n    B->>C: two\n';
    const before = await draw(head);
    const next = await draw(`${head}    A->>B: three\n`, before);
    const from = before.geometry.nodes.find(n => n.id === 'fragment:0');
    const to = next.geometry.nodes.find(n => n.id === 'fragment:0');
    if (!from || !to) throw new Error('expected the loop drawn twice');
    // The loop took a message further left: it grew that way.
    expect(to.x).toBeLessThan(from.x);
    expect(to.x + to.w).toBeGreaterThanOrEqual(from.x + from.w);
    const plan = planTransition(before, next);
    const keys = plan.scene.items
      .filter(i => i.id === 'fragment:0')
      .map(i => itemKey(i));
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(plan.moves.has(key as string)).toBe(false);
      // Kept, for a box still gliding from an earlier plan to carry on.
      expect(plan.grew?.get(key as string)?.e).toBeCloseTo(from.x - to.x, 6);
    }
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
