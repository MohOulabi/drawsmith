// Runs the bundled PDF writer in whatever engine runs this file:
//   node scripts/lib/pdf-run.mjs <bundle.js> <inputs.json> <font folder>
//   bun  scripts/lib/pdf-run.mjs <bundle.js> <inputs.json> <font folder>
// Prints one JSON object on stdout.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [bundle, inputsFile, fontFolder] = process.argv.slice(2);
const { runPdf } = await import(pathToFileURL(bundle).href);
const inputs = JSON.parse(readFileSync(inputsFile, 'utf8'));
const engine =
  typeof Bun === 'undefined' ? `Node ${process.version}` : `Bun ${Bun.version}`;
process.stdout.write(
  JSON.stringify({ engine, ...(await runPdf(inputs, fontFolder)) })
);
