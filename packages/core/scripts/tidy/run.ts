// Tidy up's long run: thousands of pictures, each disturbed at random as a
// person might disturb it, tidied, and held to the contract (order kept,
// nothing overlapping, frames holding exactly their members, locked and
// unselected boxes still, a second run changing nothing, the same answer
// on a repeat). Prints the totals, how far nodes moved, and the cases
// that failed with their seeds; `--seed <n>` replays one case and prints
// every box. The test suite runs a fixed part of this.
//
//   bun scripts/tidy/run.ts [--cases 5000] [--seed n]
import { straighten } from '../../src/commands/straighten.ts';
import {
  checkTidy,
  disturb,
  emptyTotals,
  fixturePicture,
  generatedPicture,
  type Picture,
  runCase,
  selectSome,
  settled,
  spread,
  type Totals,
} from '../../src/commands/test-tidy.ts';

const argv = process.argv.slice(2);
const flag = (name: string): number | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? Number(argv[i + 1]) : undefined;
};
const CASES = flag('--cases') ?? 5000;
const ONE = flag('--seed');

const tidied = (p: Picture): Picture => ({
  name: p.name,
  boxes: settled(p.boxes, straighten(p.boxes)),
});
const raw = ['architecture', 'k8s-cluster', 'erd-300'].map(fixturePicture);
const bases = raw.map(tidied);
const big = tidied(fixturePicture('services-2000'));

/** The picture, the way of tidying and the grid for a seed: fixtures and
 *  generated diagrams in turn, now and then a selection or a grid, and
 *  every hundredth case the 2,000-node picture. */
function caseOf(seed: number) {
  const pick =
    seed % 100 === 0
      ? big
      : seed % 4 === 3
        ? tidied(generatedPicture(seed))
        : (bases[seed % bases.length] as Picture);
  const kind =
    seed % 7 === 0 ? 'selection' : seed % 11 === 0 ? 'grid' : 'whole';
  let d = disturb(pick, seed);
  if (kind === 'selection') d = selectSome(d, seed);
  return { pick, kind, d, grid: kind === 'grid' ? 10 : 0 };
}

if (ONE !== undefined) {
  const { pick, kind, d, grid } = caseOf(ONE);
  const after = straighten(d.boxes, grid);
  const f = checkTidy(d.boxes, after);
  console.log(`${pick.name}, ${kind}, seed ${ONE}: ${d.steps.join(', ')}`);
  d.boxes.forEach((b, i) => {
    const r = after[i] as { x: number; y: number; w: number; h: number };
    const p = b.parent >= 0 ? d.boxes[b.parent]?.id : '-';
    console.log(
      `  ${b.id} in ${p}${b.frame ? ' frame' : ''}${b.fixed ? ' fixed' : ''}${b.still ? ' still' : ''}: ${[b.at.x, b.at.y, b.at.w, b.at.h].join(',')} -> ${[r.x, r.y, r.w, r.h].join(',')}`
    );
  });
  console.log({
    flips: f.flips,
    overlaps: f.overlaps,
    close: f.close,
    frames: f.frames,
    locked: f.locked,
  });
  process.exit(0);
}

const by: Record<string, Totals> = {
  whole: emptyTotals(),
  selection: emptyTotals(),
  grid: emptyTotals(),
};
const t0 = performance.now();
for (let seed = 1; seed <= CASES; seed++) {
  const { pick, kind, d, grid } = caseOf(seed);
  runCase(by[kind] as Totals, d, `${pick.name}, ${kind}, seed ${seed}`, grid);
}
const ms = performance.now() - t0;

console.log(`${CASES} cases in ${(ms / 1000).toFixed(1)} s\n`);
for (const [kind, t] of Object.entries(by)) {
  const m = spread(t.moved);
  console.log(
    `${kind.padEnd(10)} ${String(t.cases).padStart(5)} cases, ${t.nodes} nodes: order flips ${t.flips}, overlaps ${t.overlaps} (and ${t.stuck} left where one could not move), closer than the gap ${t.close}, frame faults ${t.frames}, locked or still moved ${t.locked}, second run changed ${t.secondRun}, repeat differed ${t.repeat}`
  );
  console.log(
    `${''.padEnd(10)} ${t.moved.length} nodes moved (median ${m.median.toFixed(1)}, worst ${m.worst.toFixed(1)}), ${t.movedUntouched} of them not touched by the disturbance`
  );
  for (const f of t.failures.slice(0, 10)) console.log(`   ${f}`);
}

console.log('\nStraight from the layout engine, tidied once:');
for (const p of raw) {
  const after = straighten(p.boxes);
  const f = checkTidy(p.boxes, after);
  const m = spread([...f.moved.values()]);
  const again = straighten(settled(p.boxes, after));
  const settledNow = again.every(
    (r, i) => JSON.stringify(r) === JSON.stringify(after[i])
  );
  console.log(
    `  ${p.name}: ${f.moved.size} of ${p.boxes.filter(b => !b.frame).length} nodes moved (median ${m.median.toFixed(1)}, worst ${m.worst.toFixed(1)}): ${[
      ...f.moved.entries(),
    ]
      .slice(0, 6)
      .map(([id, d]) => `${id} ${d.toFixed(0)}`)
      .join(
        ', '
      )}; a second tidy ${settledNow ? 'changes nothing' : 'changes more'}`
  );
}
