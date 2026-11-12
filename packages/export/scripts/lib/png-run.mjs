// Draws SVGs to PNG with the built server entry in whatever engine runs
// this file, and prints a hash of each PNG's bytes:
//   node scripts/lib/png-run.mjs <dist/node/index.js> <inputs.json>
//   bun  scripts/lib/png-run.mjs <dist/node/index.js> <inputs.json>
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [entry, inputsFile] = process.argv.slice(2);
const { renderPng } = await import(pathToFileURL(entry).href);
const inputs = JSON.parse(readFileSync(inputsFile, 'utf8'));
const perInput = [];
for (const { svg, options } of inputs) {
  const { png } = await renderPng(svg, options);
  perInput.push(createHash('sha256').update(png).digest('hex').slice(0, 16));
}
const engine =
  typeof Bun === 'undefined' ? `Node ${process.version}` : `Bun ${Bun.version}`;
process.stdout.write(JSON.stringify({ engine, perInput }));
