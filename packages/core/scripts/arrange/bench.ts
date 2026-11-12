// Times the layout keeper on laid-out corpus diagrams: ten boxes added to
// the 300-table ERD and to the 2,000-service diagram (42 frames), one box
// added, and every fifth box grown by half its width.
//
//   bun scripts/arrange/bench.ts
import { arrange } from '../../src/arrange/index.ts';
import { readFixture } from '../../src/arrange/test-fixtures.ts';
import type { ArrangeBox, ArrangeInput } from '../../src/arrange/types.ts';

function added(name: string, count: number): ArrangeInput {
  const f = readFixture(name);
  const old = f.boxes.map(b => ({ ...b, pinned: true }));
  const boxes: ArrangeBox[] = [...old];
  const links = [...f.links];
  for (let i = 0; i < count; i++) {
    const like = old[(i * 37) % old.length] as ArrangeBox;
    const from = old[(i * 29 + 7) % old.length] as ArrangeBox;
    const b: ArrangeBox = { id: `added_${i}`, w: like.w, h: like.h };
    if (from.frame) b.frame = from.frame;
    boxes.push(b);
    links.push({ from: from.id, to: b.id });
  }
  return { ...f, boxes, links };
}

function grown(name: string): ArrangeInput {
  const f = readFixture(name);
  return {
    ...f,
    boxes: f.boxes.map((b, i) =>
      i % 5 === 0 ? { ...b, w: b.w * 1.5, was: { w: b.w, h: b.h } } : b
    ),
  };
}

function median(input: ArrangeInput): string {
  arrange(input);
  const runs: number[] = [];
  for (let i = 0; i < 11; i++) {
    const t = performance.now();
    arrange(input);
    runs.push(performance.now() - t);
  }
  runs.sort((a, b) => a - b);
  return `${(runs[5] as number).toFixed(2)} ms (min ${(runs[0] as number).toFixed(2)})`;
}

for (const name of ['erd-300', 'services-2000']) {
  console.log(`${name}: 1 added    ${median(added(name, 1))}`);
  console.log(`${name}: 10 added   ${median(added(name, 10))}`);
  console.log(`${name}: a fifth grown ${median(grown(name))}`);
}
