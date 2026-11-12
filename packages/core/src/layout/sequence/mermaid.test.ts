import { describe, expect, it } from 'vitest';
import type { Geometry, NodeBox, Rect, Sizes } from '../../geometry/types';
import { fromMermaid } from '../../mermaid/from-mermaid';
import type { DiagramDoc } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import { defaultShapeRegistry } from '../../shapes/registry';
import { measure } from '../../svg/measure/measure';
import { DEFAULT_FACES } from '../../text/faces/default';
import { createTableMeasurer } from '../../text/measure';
import type { ElkInstance } from '../elk-types';
import { layoutDoc } from '../layout-doc';
import { sequenceProblems } from './test-checks';

/* The corpus sequence diagrams the way a page draws them: imported from
   Mermaid, measured with the real text tables, then laid out. */

const CORPUS = here('../../../../corpus/mermaid');
const MEASURER = createTableMeasurer(DEFAULT_FACES);
const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};
const FILES = [
  ...listFiles(`${CORPUS}/sequence`, '.mmd'),
  `${CORPUS}/messy/sequence-with-explanations.mmd`,
].map(f => [f.slice(CORPUS.length + 1), readText(f)] as [string, string]);

async function laid(
  file: string
): Promise<{ doc: DiagramDoc; sizes: Sizes; g: Geometry }> {
  const text = readText(`${CORPUS}/${file}`);
  const read = fromMermaid(text);
  if (read.status !== 'ok') throw new Error(`not read: ${read.status}`);
  const doc = read.doc;
  const shapes = defaultShapeRegistry;
  const { sizes } = measure(doc, { shapes, measurer: MEASURER });
  const out = await layoutDoc(doc, sizes, { shapes, elk: NO_ELK });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('sequence');
  expect(out.notes).toEqual([]);
  return { doc, sizes, g: out.geometry };
}

function box(g: Geometry, id: string): NodeBox {
  const b = g.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

function line(g: Geometry, doc: DiagramDoc, index: number): number {
  const e = doc.edges.filter(x => x.variant === 'message')[index];
  const p = g.edges.find(x => x.id === e?.id);
  return p?.points[0]?.y as number;
}

function inside(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

const stem = (b: Rect) => b.x + b.w / 2;

describe('Mermaid sequence diagrams', () => {
  it('has eight to draw', () => {
    expect(FILES).toHaveLength(8);
  });

  it.each(FILES)('%s lays out cleanly', async file => {
    const { doc, sizes, g } = await laid(file);
    expect(sequenceProblems(doc, g, false, sizes)).toEqual([]);
  });

  it('puts the last note of a fragment inside it, after its loop', async () => {
    const { doc, g } = await laid('sequence/travel-booking-saga.mmd');
    const alt = box(g, 'fragment:1');
    const loop = box(g, 'fragment:2');
    const note = box(g, 'note:1');
    expect(inside(alt, note)).toBe(true);
    expect(note.y).toBeGreaterThan(loop.y + loop.h);
    // Right of the orchestrator, not over it.
    expect(note.x).toBeGreaterThan(stem(box(g, 'Orch')));
    // The first note is inside the highlighted band, over Orch to Cars.
    const band = box(g, 'fragment:0');
    const first = box(g, 'note:0');
    expect(inside(band, first)).toBe(true);
    expect(first.x).toBeLessThan(stem(box(g, 'Orch')));
    expect(first.x + first.w).toBeGreaterThan(stem(box(g, 'Cars')));
    expect(first.y + first.h).toBeLessThan(line(g, doc, 4));
  });

  it('puts a note between the messages Mermaid puts it between', async () => {
    const { doc, g } = await laid('sequence/checkout-payment.mmd');
    const note = box(g, 'note:0');
    expect(note.y).toBeGreaterThan(line(g, doc, 8));
    expect(note.y + note.h).toBeLessThan(box(g, 'fragment:0').y);
    expect(inside(box(g, 'fragment:1'), box(g, 'note:1'))).toBe(true);
  });

  it('creates and destroys a participant at its messages', async () => {
    const { doc, g } = await laid('sequence/ci-runner-lifecycle.mmd');
    const runner = box(g, 'Runner');
    expect(runner.y + runner.h / 2).toBe(line(g, doc, 2));
    expect(runner.y + runner.h + (runner.stem as number)).toBe(line(g, doc, 8));
    expect(box(g, 'note:0').y).toBeGreaterThan(line(g, doc, 8));
  });
});
