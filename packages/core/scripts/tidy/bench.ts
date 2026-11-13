// Times Tidy up's arithmetic: the fastest of several runs on 200 and
// 2,000 nodes laid out by the real chain (the keeper's fixtures), as
// laid out, once tidied (nothing to do), disturbed, and with a node
// locked.
//
//   bun scripts/tidy/bench.ts
import { straighten, type TidyBox } from '../../src/commands/straighten.ts';
import {
  disturb,
  fixFrames,
  fixturePicture,
  settled,
} from '../../src/commands/test-tidy.ts';

function fastest(boxes: readonly TidyBox[], runs = 9): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    straighten(boxes);
    best = Math.min(best, performance.now() - t);
  }
  return best;
}

const erd = fixturePicture('erd-300');
const two = { name: '200', boxes: erd.boxes.slice(0, 200) };
const big = fixturePicture('services-2000');
for (const p of [two, big]) {
  const tidied = { name: p.name, boxes: settled(p.boxes, straighten(p.boxes)) };
  const locked = tidied.boxes.map((b, i) =>
    i === 7 && !b.frame ? { ...b, fixed: true } : { ...b }
  );
  fixFrames(locked);
  const n = p.boxes.filter(b => !b.frame).length;
  console.log(
    `${n} nodes: as laid out ${fastest(p.boxes).toFixed(1)} ms, already tidy ${fastest(tidied.boxes).toFixed(1)} ms, disturbed ${fastest(disturb(tidied, 3).boxes).toFixed(1)} ms, one locked ${fastest(disturb({ name: 'l', boxes: locked }, 5).boxes).toFixed(1)} ms`
  );
}
