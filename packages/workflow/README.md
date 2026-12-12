# @drawsmith/workflow

Steps for a workflow people draw. You describe each step type as data: the ports lines arrive at and leave by, the types they carry and how many lines each holds. The package turns that into shapes for the editor, a diagram kind, the rule that says which lines may connect, the rules a flow must meet before it runs, and a small runner that calls one handler of yours for each step. Install it to build a workflow, approval or pipeline tool where the drawing is the program.

This is a beta before version 1, so the APIs may still change.

```sh
npm install @drawsmith/workflow @drawsmith/core
```

<!-- check: declare const doc: import('@drawsmith/core').DiagramDoc; -->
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

// `doc` is a drawn workflow: steps of these types joined by lines.
const found = runStepRules(doc, [...stepTypes.pack.rules, hasStart(stepTypes)]);
if (found.length === 0) {
  const run = runWorkflow(
    stepTypes,
    doc,
    {
      trigger: ({ initial }) => ({ next: initial }),
      check: ({ values }) => (Number(values.in) > 100 ? { yes: values.in } : { no: values.in }),
      end: () => {},
    },
    { initial: 250 }
  );
  console.log((await run.ended).outcome);
}
```

## Entries

| Entry | What it holds |
| --- | --- |
| `@drawsmith/workflow` | `defineSteps`, which gives the shapes, the kind, the connection rule and the rules, then `hasStart`, `runStepRules`, `findLoop`, and the English words, `WORKFLOW_LABELS` |
| `@drawsmith/workflow/run` | `runWorkflow`, `whenAll` for a join that waits, `eventMarks` to show a run on the drawing, `RUN_MARKS` and `runMarks` |
| `@drawsmith/workflow/edit` | A delete that joins the flow across the steps it takes out, as the kind's own delete (`deleteAndJoinKindCommand`) or as a command (`deleteAndJoin`) |
| `@drawsmith/workflow/run.css` | The motion of a line a run is passing along |

No entry needs a DOM or a framework, so the same step types serve an editor in a page, a server and a script.

## In an editor

`stepTypes.kind` is the workflow as a diagram kind, named `custom:workflow`. Give it to an editor in `kinds`, and open documents whose `kind` is `custom:workflow`. The ready-made editor's tool rail then offers each step type as a node to add, the editor asks the types' connection rule about every line that ends on a step, and the two rules run under the names they have in `pack.rules`. To change any of it, start a kind of your own from it, typed by `KindTypes` from `@drawsmith/core/edit` so its parts read as an editor reads them. This one refuses lines into one step, and deletes a step by joining the lines either side of it:

<!-- check: declare const doc: import('@drawsmith/core').DiagramDoc; -->
```tsx
import { defineKind } from '@drawsmith/core';
import type { KindTypes } from '@drawsmith/core/edit';
import { defineSteps } from '@drawsmith/workflow';
import { deleteAndJoinKindCommand } from '@drawsmith/workflow/edit';
import { Editor } from '@/components/lineweight/editor/editor';

const stepTypes = defineSteps({
  start: { outs: [{ name: 'next' }] },
  archive: { ins: [{ name: 'in' }] },
});

const kinds = [
  defineKind<KindTypes>({
    extends: stepTypes.kind,
    name: stepTypes.kind.name,
    canConnect: question => {
      const said = stepTypes.canConnect(question);
      if (said !== true) return said;
      return question.to.id !== 'archive' || { allowed: false, reason: 'Nothing goes into the archive.' };
    },
    commands: { deleteElements: deleteAndJoinKindCommand },
  }),
];

export function App() {
  return <Editor shapes={stepTypes.pack.shapes} kinds={kinds} defaultDoc={doc} />;
}
```

A step type may name an icon, as the editor's icon sets name it, and the look its steps start with. A new step carries the icon before its name, and the tool rail shows it on the type's button:

```ts
import { defineSteps } from '@drawsmith/workflow';

const stepTypes = defineSteps({
  approve: { ins: [{ name: 'in' }], outs: [{ name: 'out' }], icon: 'user' },
  wait: { ins: [{ name: 'in' }], outs: [{ name: 'out' }], icon: 'clock', style: { iconColor: 'amber' } },
});
```

A run's marks are drawn in line weight and dash alone (`RUN_MARKS`). `runMarks(color)` gives the same marks in one colour of the palette, or a hex colour, for a theme: `createTheme({ marks: runMarks('indigo') })`.

A handler's `settings` are typed by its step type's settings: a type with `settings: { limit: 1000 }` gives its handler `settings.limit` as a number. A stored drawing can hold any value in its place, so check settings that come from outside. `stepTypes.lineOf(doc, id)` says which out a line leaves by and which in it arrives at, and `stepTypes.freePorts(doc, step)` gives the ports that still have room.

## A step that waits

A handler that returns no out holds its step, as a step that waits for a person does. While the run still goes on, give the held step its answer with `run.arrive`. After the run has ended, start a new one from where it stopped with `run.resumeFrom()`, which puts every held step back as it was, and add the answer after it:

<!-- check: declare const doc: import('@drawsmith/core').DiagramDoc; declare function ask(value: unknown): void; -->
```ts
import { defineSteps } from '@drawsmith/workflow';
import { runWorkflow, type StepHandlers } from '@drawsmith/workflow/run';

const stepTypes = defineSteps({
  request: { outs: [{ name: 'next' }] },
  approve: { ins: [{ name: 'in' }], outs: [{ name: 'decision' }] },
  done: { ins: [{ name: 'in' }] },
});

const handlers: StepHandlers<typeof stepTypes.byName> = {
  request: () => ({ next: 'a new laptop' }),
  approve: ({ answered, answer, resumed, values }) => {
    if (!answered) {
      if (!resumed) ask(values.in);
      return;
    }
    return { decision: answer };
  },
  done: () => {},
};

const first = runWorkflow(stepTypes, doc, handlers);
// Later, while the run still goes on, the person answers:
first.arrive({ step: 'approve', value: 'approved', answer: true });

// A run with nothing left to do ends with the held steps in `held`.
// A new run takes them up where they stopped:
const ended = await first.ended;
console.log(ended.held);
const from = [...first.resumeFrom(), { step: 'approve', value: 'approved', answer: true }];
await runWorkflow(stepTypes, doc, handlers, { from }).ended;
```

A step put back with what it held has `resumed` true and `answered` false, so it holds again without asking twice. A call with an answer has `answered` true and the answer as `answer`. `arrive` gives false when the run is over or the step is not held now.

## What it is not

The runner is not a workflow engine. It saves nothing, schedules nothing, retries nothing and has no time limits. It runs a drawing once, in memory, calling your handlers and telling you what happens as events. When you need more, run your own engine and show its state on the drawing with the same marks.

## Docs

The Drawsmith docs have guides, "Build a workflow builder", "Define the steps people can add", "Control which steps can connect", "Run a workflow" and "Show a run as it happens", and a reference page for each entry.

## Licence

MIT
