// Runs the bundled determinism core in whatever engine runs this file:
//   node scripts/text/lib/det-run.mjs <bundle.js> <labels.json>
//   bun  scripts/text/lib/det-run.mjs <bundle.js> <labels.json>
// Prints one JSON object on stdout.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [bundle, labelsFile] = process.argv.slice(2);
const { runDeterminism } = await import(pathToFileURL(bundle).href);
const labels = JSON.parse(readFileSync(labelsFile, 'utf8'));
const engine =
  typeof Bun === 'undefined' ? `Node ${process.version}` : `Bun ${Bun.version}`;
const result = runDeterminism(labels);
process.stdout.write(
  JSON.stringify({ engine, icu: process.versions.icu, ...result })
);
