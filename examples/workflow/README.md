# Run what you drew

This example is a small workflow builder: steps are step types of `@drawsmith/workflow` with cards on them, lines go from a step's outs to the next step's in, and Run walks the drawing step by step while the canvas shows what is happening. The drawing is the program. This page says how to run a drawn workflow for real, in three ways, with code from the example.

From a clone of the repository, run `bun install` and `bun run build` at its root first: the example imports the packages' built files. Then:

```sh
bun run --cwd examples/workflow dev     # http://localhost:3145
bun run --cwd examples/workflow check   # unit tests, then the page in headless Chrome
```

To start your own app from it, copy the folder and change each `workspace:*` version in `package.json` to the version you installed from npm. The editor is the design system's, which the example reads from the repository through the `@/` alias in `vite.config.ts`. In your own app, add it with shadcn as [registry/README.md](../../registry/README.md) says, and point `@/` at your own `src`.

## What the packages give you

- **Step types as data.** [src/workflow/step-types.ts](src/workflow/step-types.ts) gives `defineSteps` the five types (trigger, action, condition, wait, end): their ins and outs, the settings each starts with, and how each is drawn. What comes back is the shapes, the connection rule (`canConnect`), the rules a flow meets, and the questions the page asks about a step (`typeOf`, `portsOf`, `settingsOf`, `newStep`, `freePorts`).
- **The document as stable JSON.** What Save writes is the workflow: the steps are nodes, the lines are edges, and each step keeps its settings on itself under `meta.settings`. What may change between releases is in [COMPATIBILITY.md](../../COMPATIBILITY.md).
- **Rules that check it before a run.** The types' own rules find a step no start reaches and a required out with no line. `hasStart` finds a workflow with no trigger. `runStepRules` runs them and keeps the step each finding names, so the page lists them and selects the step ([src/ui/run-panel.tsx](src/ui/run-panel.tsx)). The page adds one choice of its own: no loop that does not go through a wait ([src/order.ts](src/order.ts), with `findLoop`).
- **A small runner.** `runWorkflow` from `@drawsmith/workflow/run` calls a handler for each step and says what happens as events, which the page turns into marks ([src/workflow/states.ts](src/workflow/states.ts)).

## What it does not do

The runner is not a workflow engine. Retries, saving a run's state so it survives a restart, schedules, secrets and time limits are an engine's work, and the packages have none of them. When you need them, use an engine, and let the drawing be how people build and watch the workflow.

## 1. Walk it with a handler per step type

A handler is given the step, its settings and the values that arrived at its ins, and returns values by out port: each key leaves by that out, along every line there. The page's condition waits and answers by its seeded chance. Yours would ask your stock service where it waits ([src/workflow/simulate.ts](src/workflow/simulate.ts)):

<!-- check: excerpt src/workflow/simulate.ts -->
```ts
condition: async ({ step, settings, values, signal }) => {
  const key = salt(step.id);
  await clock.sleep(TAKES.condition, signal);
  const yes = chance(seed, key) * 100 < settings.chance;
  return yes ? { yes: values.in } : { no: values.in };
},
```

The run says what happens as events (`step-started`, `step-finished` with the outs taken and the lines followed, `step-failed` with the reason, `ended` with how the run ended), and [src/workflow/run-log.ts](src/workflow/run-log.ts) writes the page's log from them. A handler that throws fails its step and ends the run. One that names an out its step does not have fails too, and says so. A loop runs until a handler leaves it by another out, or until the page's limit of 400 calls, which the log names. A step turned off is passed over by its first out: the page wraps each handler for that (`withOffSwitch`).

The page's handlers are simulated: each step only waits and makes seeded random choices, on a clock of the simulation's own, so the same seed always gives the same log. The same file runs outside the page with the same handlers and prints the same log:

```sh
bun scripts/run.ts order.workflow.json --seed 5
```

It exits with 1 and prints the findings when the file breaks a rule. The example's check runs it and holds its log equal to the page's.

## 2. Translate it into your engine's format

If you already run an engine, translate the document into what it reads and let it run. [src/workflow/to-machine.ts](src/workflow/to-machine.ts) writes the workflow as a plain state machine, in the shape many engines take, with no dependency on any of them: each step a state, each out an event, each line a transition, an end a final state. It asks `stepTypes.lineOf` which out each line leaves by, since a saved line may name its port, a side or nothing.

<!-- check: import { toMachine } from './src/workflow/to-machine'; import { sampleWorkflow } from './src/workflow/sample'; import { orderStepTypes } from './src/workflow/step-types'; const stepTypes = orderStepTypes(false, {}, 6); -->
```ts
toMachine(stepTypes, sampleWorkflow('en'), 'order').states.stock;
// { on: { yes: 'payment', no: 'restock' },
//   meta: { stepType: 'condition', name: 'Stock check', settings: { ... } } }
```

A loop in the drawing is a loop in the machine and needs nothing more.

## 3. Send the file to your server and stream the state back

Save gives the workflow as one JSON file. Send that to your server, run it there (with the runner and real handlers, or with your engine), and send each event back to the page as it happens. The events hold ids and names, never values, so they are plain JSON, and the page needs nothing else from the run: it turns each one into marks with `eventMarks`, as it does for its own runs. [src/workflow/play.ts](src/workflow/play.ts) is the server's side, run by the script, and [src/workflow/player.ts](src/workflow/player.ts) is the page's.

The marks here are the package's `running`, `held`, `done`, `failed`, `flowing` and `passed`, in the palette's ink, with the page's own `waiting` and `skipped`. A picture exported during a run shows them too.

## The editing that keeps a workflow whole

- A click on an out's point makes a step of the same type there, connected to it, named after its type ("Action", then "Action 2"), with the focus in its name field.
- Delete and Backspace run `deleteAndJoin` from `@drawsmith/workflow/edit`: a step with one line in and one out is taken out of the flow and the lines either side are joined, when the connection rule allows the joined line. Otherwise it deletes as the editor's delete does. It is one undo step.
