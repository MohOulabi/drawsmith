// A fresh layout held against a drawing from the places it gives, over the
// corpus in all four directions and over generated nested diagrams: each
// document is laid out afresh, its node places are written in, and it is
// laid out again from them. Both drawings must have the same frames. Prints,
// for each set, how many cases had a frame laid out narrower than its
// title, a frame whose box changed, a frame reaching outside its fresh box,
// a frame over a frame that is neither inside it nor round it, and a frame
// over a node that is not its member, then the first cases of each with
// what went wrong, and exits with 1 when there is any. The test suite runs
// a fixed part of this.
//
//   bun scripts/layout/places.ts [--cases 500] [--slow]

import {
  corpusGraphs,
  measuredSizes,
  nestedDiagram,
  type PlacesProblems,
  placesProblems,
  turned,
} from '../../src/layout/test-places.ts';
import { testSizes } from '../../src/layout/test-sizes.ts';
import type { DiagramDoc, Direction } from '../../src/model/types.ts';

const argv = process.argv.slice(2);
const at = argv.indexOf('--cases');
const CASES = at >= 0 ? Number(argv[at + 1]) : 500;
const DIRECTIONS: Direction[] = ['TB', 'BT', 'LR', 'RL'];
const KINDS = [
  'narrow',
  'differed',
  'grew',
  'strangers',
  'nonMembers',
] as const;
/** How many cases of each kind are printed. */
const SHOW = 8;

let failed = false;

async function run(
  name: string,
  cases: [string, DiagramDoc, (d: DiagramDoc) => ReturnType<typeof testSizes>][]
) {
  let laid = 0;
  const count = {
    narrow: 0,
    differed: 0,
    grew: 0,
    strangers: 0,
    nonMembers: 0,
  };
  const shown = {
    narrow: [],
    differed: [],
    grew: [],
    strangers: [],
    nonMembers: [],
  } as Record<(typeof KINDS)[number], string[]>;
  for (const [label, doc, sizes] of cases)
    for (const direction of DIRECTIONS) {
      const d = turned(doc, direction);
      const p: PlacesProblems | null = await placesProblems(d, sizes(d), {
        worker: false,
      });
      if (!p) continue;
      laid++;
      for (const k of KINDS)
        if (p[k].length > 0) {
          failed = true;
          count[k]++;
          if (shown[k].length < SHOW)
            shown[k].push(`${label} ${direction} ${k}: ${p[k].join('; ')}`);
        }
    }
  console.log(
    `${name}: ${laid} laid out; ${count.narrow} with a frame narrower than its title, ${count.differed} with a frame that changed, ${count.grew} with a frame that grew out of its fresh box, ${count.strangers} with a frame over a stranger, ${count.nonMembers} with a frame over a non-member`
  );
  for (const k of KINDS) for (const s of shown[k]) console.log(`  ${s}`);
}

await run(
  'corpus',
  corpusGraphs(argv.includes('--slow')).map(([f, d]) => [f, d, measuredSizes])
);
await run(
  'nested',
  Array.from(
    { length: CASES },
    (_, i) => [`seed ${i}`, nestedDiagram(i), testSizes] as const
  ).map(([a, b, c]) => [a, b, c])
);
process.exit(failed ? 1 : 0);
