// Runs a saved workflow outside the page: the file the page's Save writes,
// checked with the rules the page's problems list uses and run with the
// same simulated handlers and seed, printing the same log the page shows.
// A host's server does the same with its own handlers, and sends the
// events to a page that shows them as marks.
//
//   bun scripts/run.ts <workflow.json> [--seed 1] [--lang en|ar]
//
// Exits 0 when the run is over, 1 when the file breaks a rule (the
// problems are printed) or a step fails, and 2 when it cannot be read.

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { coerceDoc } from '@drawsmith/core';
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import type { LogLine } from '@/components/workflow/run-log';
import { type Lang, WORDS } from '../src/words.ts';
import { playLog } from '../src/workflow/play.ts';
import { orderStepTypes } from '../src/workflow/step-types.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: 'string', default: '1' },
    lang: { type: 'string', default: 'en' },
  },
});
const file = positionals[0];
const seed = Math.max(1, Number(values.seed) || 1);
const lang: Lang = values.lang === 'ar' ? 'ar' : 'en';
if (!file) {
  console.error('usage: bun scripts/run.ts <workflow.json> [--seed n]');
  process.exit(2);
}

let text: string;
try {
  text = readFileSync(file, 'utf8');
} catch {
  console.error(`${file}: cannot be read`);
  process.exit(2);
}
let json: unknown;
try {
  json = JSON.parse(text);
} catch {
  console.error(`${file}: not JSON`);
  process.exit(2);
}
// The page opens a file the same way.
const doc = coerceDoc(json).doc;
const words = WORDS[lang];
const stepTypes = orderStepTypes(
  lang === 'ar',
  words.labels,
  DEFAULT_THEME.node.padding
);
const say = (l: LogLine) =>
  console.log(`${words.seconds(l.at)}  ${words.line(l)}`);

const { lines, outcome } = await playLog(stepTypes, doc, seed);
for (const line of lines) say(line);
process.exit(outcome === 'completed' ? 0 : 1);
