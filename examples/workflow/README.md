# Run what you drew

This example is a small workflow builder: steps are a host's own shapes with cards on them, lines go from a step's outputs to the next step's input, and Run walks the drawing step by step while the canvas shows what is happening. The drawing is the program. This page says how to run a drawn workflow for real, in three ways, with code from the example.

```sh
bun run --cwd examples/workflow dev     # http://localhost:3145
bun run --cwd examples/workflow check   # unit tests, then the page in headless Chrome
```

## What the library gives you

- **The document as stable JSON.** What Save writes is the workflow: the steps are nodes, the lines are edges, and each step keeps its settings on itself under `meta` (`{ "settings": { "service": "Payments", "fails": "never" } }`). What may change between releases is in [COMPATIBILITY.md](../../COMPATIBILITY.md).
- **Rules that check it before a run.** A rule reports and never repairs (`Rule`, `runRules` from `@drawsmith/core`). Here one rule finds a workflow with no trigger, a step nothing reaches and a condition with a branch missing ([src/workflow/problems.ts](src/workflow/problems.ts)); the page lists them, and the runner refuses to start while there are any. `canConnect` stops most of them being drawn at all ([src/workflow/connections.ts](src/workflow/connections.ts)).
- **The document read as a graph.** `readGraph(doc)` from `@drawsmith/core/graph` gives each node's lines in and out, grouped by the point they leave or arrive at, the starts and the ends, what no start reaches, which lines close loops, and an order to walk in. It is plain code with no DOM, so it runs in a page, a worker or a server, and gives the same answers in each.
- **Marks.** A mark is a word on a drawn element, styled by the theme (`createMarks`, `useMarks`, `theme.marks`). Whatever runs the workflow, wherever it runs, says what each step is doing and the page shows it live on the drawing ([src/workflow/states.ts](src/workflow/states.ts)).

## What it does not do

The library is not a workflow engine. Retries, saving a run's state so it survives a restart, schedules, secrets and time limits are an engine's work, and the library has none of them. When you need them, use an engine, and let the drawing be how people build and watch the workflow.

## 1. Walk it yourself, with a handler per kind of step

[src/workflow/run.ts](src/workflow/run.ts) is a small runner, under three hundred lines with its comments. It checks the document with the rules, reads it with `readGraph`, starts at every step nothing leads to, calls your handler for the step's kind, and follows the lines that leave by the output your handler names:

```ts
const lines = graph
  .outgoing(id)
  .filter(l => (l.port ?? first) === output)
  .map(l => l.edge);
```

A handler is an async function given the step, its settings (from the step's `meta`) and the value so far, returning the output to leave by and the value to hand on. The page's condition waits and answers by its seeded chance; yours would ask your stock service where it waits:

```ts
condition: async ({ step, settings, value }) => {
  const key = salt(step.id);
  await clock.sleep(TAKES.condition);
  const yes = chance(seed, key) * 100 < Number(settings.chance);
  return { output: yes ? 'yes' : 'no', value };
},
```

It says what happens as events (`started`, `finished` with the output taken, `skipped` for a step turned off, `failed` with the reason, `done` with how the run ended), and the page turns them into marks ([src/workflow/player.ts](src/workflow/player.ts)). A handler that throws fails its step and stops the run; one that names an output its step does not have fails too, and says so. A loop runs until a handler leaves it by another output, or until the step limit (400 by default), which the log names. Starts run side by side, and a step reached along two lines runs once for each.

The page's own handlers are simulated ([src/workflow/simulate.ts](src/workflow/simulate.ts)): each step only waits and makes seeded random choices, on a clock of the simulation's own, so the same seed always gives the same log. The same file runs outside the page with the same handlers and prints the same log:

```sh
bun scripts/run.ts order.workflow.json --seed 5
```

It exits with 1 and prints the problems when the file breaks a rule. The example's check runs it and holds its log equal to the page's.

## 2. Translate it into your engine's format

If you already run an engine, translate the document into what it reads and let it run. [src/workflow/to-machine.ts](src/workflow/to-machine.ts) writes the workflow as a plain state machine, in the shape engines such as XState take, with no dependency on any of them: each step a state, each output an event, each line a transition, an end a final state.

```ts
toMachine(sampleWorkflow('en'), 'order').states.stock;
// { on: { yes: 'payment', no: 'restock' },
//   meta: { kind: 'condition', name: 'Stock check', settings: { ... } } }
```

A loop in the drawing is a loop in the machine and needs nothing more. The same pattern serves any engine: read the graph, write its format.

## 3. Send the file to your backend and stream the state back

Save gives the workflow as one JSON file. Send that to your server, run it there (with the runner above and real handlers, or with your engine), and send each event back to the page as it happens. The events are plain JSON, and the page needs nothing else from the run: it turns each one into marks, as it does for its own runs.

The server's side is what [scripts/run.ts](scripts/run.ts) does with a saved file, where `onEvent` would send the event instead of printing it:

```ts
const doc = coerceDoc(json).doc;
const done = await runWorkflow(doc, simulatedHandlers(seed, clock), {
  now: clock.now,
  onEvent: event => {
    for (const line of logLines(doc, event)) say(line);
  },
}).done;
```

The page's side is what [src/workflow/player.ts](src/workflow/player.ts) does with each event it is told:

```ts
const changes = eventMarks(event);
if (Object.keys(changes).length) marks.update(changes);
```

The marks the theme knows here are `waiting`, `running`, `done`, `failed` and `skipped` for steps, and `flowing` and `passed` for lines. A picture exported during a run shows them too.

## The editing that keeps a workflow whole

- A click on an output's point makes a step of the same kind there, connected to it, named after its kind ("Action", then "Action 2"), with the focus in its name field.
- Delete and Backspace run the workflow's own delete (`custom:deleteSteps`, [src/workflow/delete.ts](src/workflow/delete.ts)): a step with one line in and one out is taken out of the flow and the lines either side are joined, when the connection rules allow the joined line; otherwise it deletes as the editor's delete does. It is one undo step.
