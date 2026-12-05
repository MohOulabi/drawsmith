# @drawsmith/workflow

Steps for a workflow people draw. You describe each step type as data: the ports lines arrive at and leave by, the types they carry and how many lines each holds. The package turns that into shapes for the editor, the rule that says which lines may connect, the rules a flow must meet before it runs, and a small runner that calls one handler of yours for each step.

```ts
import { defineSteps, hasStart, runStepRules } from '@drawsmith/workflow';
import { runWorkflow } from '@drawsmith/workflow/run';

const stepTypes = defineSteps({
  trigger: { outs: [{ name: 'next', maxEdges: 1 }] },
  check: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'yes', required: true }, { name: 'no', required: true }],
  },
  end: { ins: [{ name: 'in' }] },
});

const found = runStepRules(doc, [...stepTypes.pack.rules, hasStart(stepTypes)]);
if (found.length === 0)
  await runWorkflow(stepTypes, doc, {
    trigger: ({ initial }) => ({ next: initial }),
    check: ({ values }) => (Number(values.in) > 100 ? { yes: values.in } : { no: values.in }),
    end: () => {},
  }, { initial: 250 }).ended;
```

## In an editor

`stepTypes.kind` is the workflow as a diagram kind, named `custom:workflow`. Give it to an editor in `kinds`, beside the step types' shapes, and open documents whose `kind` is `custom:workflow`. The ready-made editor's tool rail then offers each step type as a node to add, and the editor asks the types' connection rule about every line that ends on a step. The two rules run wherever rules run with the kinds given (`runRules(doc, [], { kinds })`), under the names they have in `pack.rules`. To change any of it, start a kind of your own from it. A field you give replaces the kind's own, so this one asks the types' connection rule before its own, and puts the delete that keeps the flow joined in place of the editor's own:

```tsx
import { defineKind } from '@drawsmith/core';
import { joinedDelete } from '@drawsmith/workflow/edit';

const kinds = [
  defineKind({
    extends: stepTypes.kind,
    name: stepTypes.kind.name,
    canConnect: question => {
      const said = stepTypes.canConnect(question);
      if (said !== true) return said;
      return question.to.id !== 'archive' || { allowed: false, reason: 'Nothing goes into the archive.' };
    },
    commands: { deleteElements: joinedDelete },
  }),
];

<Editor shapes={stepTypes.pack.shapes} kinds={kinds} defaultDoc={doc} />;
```

A document of steps that names another kind is drawn and edited as a plain one. The kind does not apply to it.

## Install

```sh
npm install @drawsmith/workflow @drawsmith/core
```

## Entries

- `@drawsmith/workflow`: `defineSteps`, which gives the shapes, the connection rule, the rules and the workflow as a kind, then `hasStart`, `runStepRules`, `findLoop` and the English words, `WORKFLOW_LABELS`.
- `@drawsmith/workflow/run`: `runWorkflow`, `whenAll`, `eventMarks` and `RUN_MARKS`.
- `@drawsmith/workflow/edit`: a delete that joins the flow across the steps it takes out, as the kind's own delete (`joinedDelete`) or as a command of its own (`deleteAndJoin`).
- `@drawsmith/workflow/run.css`: the motion of a line a run is passing along.

No entry needs a DOM or a framework, so the same step types serve an editor in a page, a server and a script.

## What it is not

The runner is not a workflow engine. It saves nothing, schedules nothing, retries nothing and has no time limits. It runs a drawing once, in memory, calling your handlers and telling you what happens as events. When you need more, run your engine and show its state on the drawing with the same marks.

## Licence

MIT
