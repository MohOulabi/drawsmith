// Runs a pipeline in Node with no page: checks it with its rules, runs it
// over the example data, and prints each event as one line of JSON and
// what reached each sink. A server does the same with its own data, and
// sends the events to a page that shows them as marks.
//
//   node scripts/run.ts [pipeline.json]
//
// With no file it runs the sample pipeline. Exits 0 when the run
// completes, 1 when the pipeline breaks a rule (the findings are printed)
// or a step fails, and 2 when the file cannot be read.

import { readFileSync } from 'node:fs';
import { coerceDoc } from '@drawsmith/core';
import { runStepRules } from '@drawsmith/workflow';
import { runWorkflow } from '@drawsmith/workflow/run';
import {
  DATA,
  pipelineHandlers,
  RULES,
  STEP_TYPES,
  samplePipeline,
} from '../src/pipeline.ts';

const file = process.argv[2];
let doc = samplePipeline();
if (file) {
  try {
    doc = coerceDoc(JSON.parse(readFileSync(file, 'utf8'))).doc;
  } catch {
    console.error(`${file}: cannot be read as a pipeline`);
    process.exit(2);
  }
}

const found = runStepRules(doc, RULES);
if (found.length) {
  console.log('The pipeline cannot run until these are put right:');
  for (const f of found)
    console.log(`  ${f.code} ${f.step ?? ''}: ${f.message}`);
  process.exit(1);
}

const ended = await runWorkflow(
  STEP_TYPES,
  doc,
  pipelineHandlers(DATA, (name, value) =>
    console.log(`${name}: ${JSON.stringify(value)}`)
  ),
  { runId: 'pipeline', onEvent: event => console.log(JSON.stringify(event)) }
).ended;
process.exit(ended.outcome === 'completed' ? 0 : 1);
