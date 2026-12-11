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

A step type may name an icon, as the editor's icon sets name it, and the look its steps start with. `stepTypes.newStep` puts the icon on the new step, drawn before its name, and the tool rail shows it on the type's button, so a decision, a person's task and a timer read apart at a glance. The element list and the inspector call each step by its type's name, and the element list draws each step by its icon.

```ts
const stepTypes = defineSteps({
  approve: { ins: [{ name: 'in' }], outs: [{ name: 'out' }], icon: 'user' },
  wait: { ins: [{ name: 'in' }], outs: [{ name: 'out' }], icon: 'clock', style: { iconColor: 'amber' } },
});
```

A run's marks are drawn in line weight and dash alone (`RUN_MARKS`). `runMarks(color)` gives the same marks in one colour of the palette, or a hex colour, for a theme: `createTheme({ marks: runMarks('indigo') })`.

A handler's `settings` are typed by its step type's settings. A type with `settings: { limit: 1000 }` gives its handler `settings.limit` as a number, with no cast and no cost when the run goes. A stored drawing can hold any value in its place, so check settings that come from outside. `SettingsOf<typeof stepTypes.byName.route>` names the type.

A saved line may name the port it leaves by, a side of the step, or nothing, and older files hold all three. `stepTypes.lineOf(doc, id)` is the one way to ask which out a line leaves by and which in it arrives at, read as the runner and the rules read it, or null for a line that is not in the flow. `stepTypes.freePorts(doc, step)` gives the ports that still have room.

## A step that waits

A handler that returns no out holds its step. While the run still goes on, for a timer or another branch, give the held step its answer with `run.arrive`. The step is called with it at once:

```ts
const run = runWorkflow(stepTypes, doc, handlers);
// Later, when the person answers:
run.arrive({ step: 'approve', value: 'approved', answer: true });
```

`arrive` says false when the run is over or the step is not held now. A run with nothing left to do ends with the held steps in `ended.held`. To go on after that, start a new run from where this one stopped: `run.resumeFrom()` gives the entries that put every held step back as it was, a join keeping what already reached it. Add the answer after them:

```ts
const first = runWorkflow(stepTypes, doc, handlers);
await first.ended;
const from = [
  ...first.resumeFrom(),
  { step: 'approve', value: 'approved', answer: true },
];
await runWorkflow(stepTypes, doc, handlers, { from }).ended;
```

The handler tells the two calls apart with no look at the value. A step put back with what it held has `resumed` true and `answered` false, so it holds again without asking twice. A call with an answer has `answered` true and the answer as `answer`, while `values` keep what reached its ins:

```ts
approve: ({ answered, answer, resumed, values }) => {
  if (!answered) {
    if (!resumed) ask(values.in);
    return;
  }
  return { decision: answer };
},
```

## Install

```sh
npm install @drawsmith/workflow @drawsmith/core
```

## Entries

- `@drawsmith/workflow`: `defineSteps`, which gives the shapes, the connection rule, the rules and the workflow as a kind, then `hasStart`, `runStepRules`, `findLoop` and the English words, `WORKFLOW_LABELS`.
- `@drawsmith/workflow/run`: `runWorkflow`, `whenAll`, `eventMarks`, `RUN_MARKS` and `runMarks`.
- `@drawsmith/workflow/edit`: a delete that joins the flow across the steps it takes out, as the kind's own delete (`joinedDelete`) or as a command of its own (`deleteAndJoin`).
- `@drawsmith/workflow/run.css`: the motion of a line a run is passing along.

No entry needs a DOM or a framework, so the same step types serve an editor in a page, a server and a script.

## What it is not

The runner is not a workflow engine. It saves nothing, schedules nothing, retries nothing and has no time limits. It runs a drawing once, in memory, calling your handlers and telling you what happens as events. When you need more, run your engine and show its state on the drawing with the same marks.

## Licence

MIT
