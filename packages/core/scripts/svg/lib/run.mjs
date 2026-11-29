// Runs the bundled drawing pipeline in whatever engine runs this file:
//   node scripts/svg/lib/run.mjs <bundle.js> <inputs.json>
//   bun  scripts/svg/lib/run.mjs <bundle.js> <inputs.json>
// Prints one JSON object on stdout.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [bundle, inputsFile] = process.argv.slice(2);
const { runDeterminism } = await import(pathToFileURL(bundle).href);
const inputs = JSON.parse(readFileSync(inputsFile, 'utf8'));
const engine =
  typeof Bun === 'undefined' ? `Node ${process.version}` : `Bun ${Bun.version}`;
process.stdout.write(
  JSON.stringify({ engine, ...(await runDeterminism(inputs)) })
);
