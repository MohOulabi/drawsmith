# @drawsmith/workflow

Steps for a workflow people draw. You describe each kind of step as data: the ports lines arrive at and leave by, the types they carry and how many lines each holds. The package turns that into shapes for the editor, the rule that says which lines may connect, the rules a flow must meet before it runs, and a small runner that calls one handler of yours for each step.

```ts
import { defineStepKinds, hasStart, runStepRules } from '@drawsmith/workflow';
import { runWorkflow } from '@drawsmith/workflow/run';

const kinds = defineStepKinds({
  trigger: { outs: [{ name: 'next', maxEdges: 1 }] },
  check: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'yes', required: true }, { name: 'no', required: true }],
  },
  end: { ins: [{ name: 'in' }] },
});

const found = runStepRules(doc, [...kinds.pack.rules, hasStart(kinds)]);
if (found.length === 0)
  await runWorkflow(kinds, doc, {
    trigger: ({ initial }) => ({ next: initial }),
    check: ({ values }) => (Number(values.in) > 100 ? { yes: values.in } : { no: values.in }),
    end: () => {},
  }, { initial: 250 }).ended;
```

## Install

```sh
npm install @drawsmith/workflow @drawsmith/core
```

## Entries

- `@drawsmith/workflow`: `defineStepKinds`, the connection rule, the rules (`hasStart`, `runStepRules`), `findLoop` and the English words, `WORKFLOW_LABELS`.
- `@drawsmith/workflow/run`: `runWorkflow`, `whenAll`, `eventMarks` and `RUN_MARKS`.
- `@drawsmith/workflow/edit`: `deleteAndJoin`, a delete that joins the flow across the steps it takes out.
- `@drawsmith/workflow/run.css`: the motion of a line a run is passing along.

No entry needs a DOM or a framework, so the same step kinds serve an editor in a page, a server and a script.

## What it is not

The runner is not a workflow engine. It saves nothing, schedules nothing, retries nothing and has no time limits. It runs a drawing once, in memory, calling your handlers and telling you what happens as events. When you need more, run your engine and show its state on the drawing with the same marks.

## Licence

MIT
