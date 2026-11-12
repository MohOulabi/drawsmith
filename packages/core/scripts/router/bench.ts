// The router's timings on the corpus fixtures, in Bun and, when a local
// Chrome is found, in headless Chrome on the page's main thread:
//
//   bun scripts/router/bench.ts [--only <text>] [--no-chrome] [--check]
//
// For each fixture: routing every edge from scratch (median of three).
// For the larger ones also a drag: an ordinary node (the one of median
// degree) and the busiest node, each moved 60 frames with 5 ms of routing
// per frame, each frame timed from `move` to the end of `step`. Times are wall-clock milliseconds; a busy machine
// makes them slower.
//
// --check holds the drag bars on the 200-node fixture in every engine run,
// and exits with 1 when one is missed: an ordinary node's frames under
// 8 ms at the 95th percentile, and the hub's under 16 ms at the 95th
// percentile. Run it on a quiet machine.
import { fixtureNames, readFixture } from '../../src/router/test-fixtures.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';
import { measure, type Spread, type Timings } from './lib/measure.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--only');
const only = at >= 0 ? args[at + 1] : undefined;
const DRAGS = new Set([
  'services-200',
  'cycles-claims-150',
  'erd-300',
  'services-500',
]);

const names = fixtureNames().filter(n => !only || n.includes(only));
const inputs = names.map(n => {
  const { current: _, ...input } = readFixture(n);
  return input;
});

const f = (v: number) => v.toFixed(2);
const s = (x: Spread | undefined) =>
  x ? `${f(x.median)} / ${f(x.p95)} / ${f(x.max)}` : '';

const failures: string[] = [];

function check(engine: string, rows: Timings[]): void {
  const r = rows.find(x => x.name === 'services-200');
  if (!r?.typical || !r.hub) return;
  if (r.typical.frames.p95 >= 8)
    failures.push(`${engine}: ordinary node p95 ${f(r.typical.frames.p95)} ms`);
  if (r.hub.frames.p95 >= 16)
    failures.push(`${engine}: hub p95 ${f(r.hub.frames.p95)} ms`);
}

function print(engine: string, rows: Timings[]): void {
  check(engine, rows);
  console.log(`\n${engine}`);
  console.log(
    '| Fixture | Nodes | Edges | Full route | Ordinary node drag: median / p95 / max | Hub drag (edges): median / p95 / max | Settle on drop |'
  );
  console.log('| --- | --- | --- | --- | --- | --- | --- |');
  for (const r of rows)
    console.log(
      `| ${r.name} | ${r.nodes} | ${r.edges} | ${f(r.full)} | ${s(r.typical?.frames)} | ${r.hub ? `${s(r.hub.frames)} (${r.hub.degree})` : ''} | ${r.hub ? f(r.hub.drop) : ''} |`
    );
}

// Warm the engine up once so the first fixture is not charged for it.
measure('warm-up', inputs[0] ?? { obstacles: [], edges: [] }, false);
print(
  `Bun ${Bun.version}`,
  names.map((n, i) =>
    measure(n, inputs[i] as Parameters<typeof measure>[1], DRAGS.has(n))
  )
);

const chrome = args.includes('--no-chrome') ? undefined : findChrome();
if (!chrome) console.log('\nChrome: skipped');
else {
  const built = await Bun.build({
    entrypoints: [`${import.meta.dir}/lib/measure.ts`],
    target: 'browser',
    format: 'esm',
    minify: true,
  });
  const code = (await built.outputs[0]?.text()) ?? '';
  const session = await openChrome(chrome);
  const page = session.page;
  // The bundle's exports, made reachable from evaluate.
  await page.addScriptTag({
    type: 'module',
    content: `${code.replace(/export\s*\{([^}]*)\};?\s*$/, (_, list) => `window.__bench={${list.replace(/(\w+) as (\w+)/g, '$2:$1')}};`)}`,
  });
  await page.waitForFunction('window.__bench');
  const rows: Timings[] = [];
  await page.evaluate(
    i =>
      (
        window as unknown as { __bench: { measure: typeof measure } }
      ).__bench.measure('warm-up', i, false),
    inputs[0] ?? { obstacles: [], edges: [] }
  );
  for (let i = 0; i < names.length; i++)
    rows.push(
      await page.evaluate(
        (n, input, d) =>
          (
            window as unknown as { __bench: { measure: typeof measure } }
          ).__bench.measure(n, input, d),
        names[i] as string,
        inputs[i] as Parameters<typeof measure>[1],
        DRAGS.has(names[i] as string)
      )
    );
  print(`Chrome ${session.version} (headless, main thread)`, rows);
  await session.browser.close();
}

if (args.includes('--check')) {
  if (failures.length) {
    console.log(`\nMissed:\n${failures.join('\n')}`);
    process.exit(1);
  }
  console.log('\nAll drag bars held.');
}
