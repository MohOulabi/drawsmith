// Checks that the router gives the same bytes in Bun, Node and headless
// Chrome: every fixture but the largest is routed and dragged in each, and
// the fingerprints of the output must match.
//
//   bun scripts/router/determinism.ts
//
// Node and Chrome run the same code bundled by Bun; Chrome is skipped when
// none is found. Exits with 1 when the fingerprints differ.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixtureNames, readFixture } from '../../src/router/test-fixtures.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';
import { fingerprint } from './lib/fingerprint.ts';

const inputs = fixtureNames()
  .filter(n => n !== 'services-500')
  .map(n => {
    const { current: _, name: __, ...input } = readFixture(n);
    return input;
  });

const results: [string, string][] = [
  [`Bun ${Bun.version}`, fingerprint(inputs)],
];

const built = await Bun.build({
  entrypoints: [join(import.meta.dir, 'lib', 'fingerprint.ts')],
  target: 'browser',
  format: 'esm',
});
const code = (await built.outputs[0]?.text()) ?? '';
const dir = mkdtempSync(join(tmpdir(), 'router-determinism-'));
const data = join(dir, 'inputs.json');
writeFileSync(data, JSON.stringify(inputs));
writeFileSync(join(dir, 'fingerprint.mjs'), code);
writeFileSync(
  join(dir, 'run.mjs'),
  "import { readFileSync } from 'node:fs';\n" +
    "import { fingerprint } from './fingerprint.mjs';\n" +
    `console.log(fingerprint(JSON.parse(readFileSync(${JSON.stringify(data)}, 'utf8'))));\n`
);
const node = Bun.spawnSync(['node', join(dir, 'run.mjs')]);
results.push([
  `Node ${Bun.spawnSync(['node', '--version']).stdout.toString().trim()}`,
  node.stdout.toString().trim() || node.stderr.toString().trim(),
]);

const chrome = findChrome();
if (chrome) {
  const session = await openChrome(chrome);
  await session.page.addScriptTag({
    type: 'module',
    content: code.replace(
      /export\s*\{([^}]*)\};?\s*$/,
      (_, list: string) =>
        `window.__router={${list.replace(/(\w+) as (\w+)/g, '$2:$1')}};`
    ),
  });
  await session.page.waitForFunction('window.__router');
  const print = await session.page.evaluate(
    i =>
      (
        window as unknown as {
          __router: { fingerprint: (x: typeof i) => string };
        }
      ).__router.fingerprint(i),
    inputs
  );
  results.push([`Chrome ${session.version}`, print]);
  await session.browser.close();
} else console.log('Chrome: skipped');

for (const [engine, print] of results) console.log(`${engine}: ${print}`);
const same = results.every(([, p]) => p === results[0]?.[1]);
console.log(same ? 'The same bytes everywhere.' : 'The output differs.');
if (!same) process.exit(1);
