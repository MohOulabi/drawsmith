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
import { type Lang, WORDS } from '../src/words.ts';
import { runWorkflow } from '../src/workflow/run.ts';
import { logLines, START_LINE } from '../src/workflow/run-log.ts';
import { createSimClock, simulatedHandlers } from '../src/workflow/simulate.ts';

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
const say = (l: typeof START_LINE) =>
  console.log(`${words.seconds(l.at)}  ${words.line(l)}`);

const clock = createSimClock(0);
say(START_LINE);
const done = await runWorkflow(doc, simulatedHandlers(seed, clock), {
  now: clock.now,
  onEvent: event => {
    for (const line of logLines(doc, event)) say(line);
  },
}).done;
clock.stop();
process.exit(done.end === 'finished' ? 0 : 1);
