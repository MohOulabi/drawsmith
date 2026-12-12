# Approvals

This example is an approval flow a small team could use. A request comes in. A rule sends it one way when the amount is under a limit and another way when it is over. Over the limit, three things start at once: a person is asked to approve, the budget is checked, and a reminder waits on a timer. A join waits for the answer and the check, and the result is written down. The flow is drawn in the design system's editor, runs in the page, and shows where it is on the drawing as it goes.

From a clone of the repository, run `bun install` and `bun run build` at its root first: the example imports the packages' built files. Then:

```sh
bun run --cwd examples/approvals dev     # http://localhost:3158
bun run --cwd examples/approvals test    # the step types and whole runs
bun run --cwd examples/approvals check   # the tests, then the page in Chrome
```

To start your own app from it, copy the folder and change each `workspace:*` version in `package.json` to the version you installed from npm. The editor is the design system's, which the example reads from the repository through the `@/` alias in `vite.config.ts`. In your own app, add it with shadcn as [registry/README.md](../../registry/README.md) says, and point `@/` at your own `src`.

Add `?lang=ar` for the Arabic page, `?theme=dark` for the dark one, and `?sample=unfinished` to open the flow with its last step missing.

## The step types

[src/flow/step-types.ts](src/flow/step-types.ts) gives `defineSteps` eight step types: request, route, parallel, approve, check, reminder, join and record. Each says the ports its lines arrive at and leave by, the settings it starts with, the fields the inspector shows for them, and its icon.

<!-- check: excerpt src/flow/step-types.ts -->
```ts
approve: {
  ins: [{ name: 'in', accepts: 'request', maxEdges: 1 }],
  outs: [{ name: 'decision', type: 'decision', maxEdges: 1, required: true }],
  settings: { approver: 'Omar' },
  shape: SHAPE,
  icon: 'user',
  data: { fields: [{ key: 'approver', type: 'text' }] },
},
```

The icon is named as the editor's icon sets name it. A new step of the type carries it, drawn before the step's name, so a decision, a person's approval, a timer, a split and a join read apart at a glance on the canvas and in every picture. The approval, the budget check, the timer, the request and the record use built-in icons. The decision, the split and the join use three icons of the page's own, given to the editor before the built-in ones ([src/flow/icons.ts](src/flow/icons.ts)):

<!-- check: excerpt src/flow/icons.ts -->
```ts
const FLOW = svgIconSet(
  {
    route: icon('M12 3L21 12L12 21L3 12Z'),
    split: icon('M3 12H9M9 12L15 5H21M9 12H21M9 12L15 19H21'),
    join: icon('M3 5H9L15 12H21M3 12H15M3 19H9L15 12'),
  },
  { prefix: 'flow', label: 'Flow' }
);

/** The page's icons, then the built-in ones. */
export const APPROVAL_ICONS = combineIcons([FLOW, builtinIconSet]);
```

The page gives the editor `icons={APPROVAL_ICONS}` ([src/page.tsx](src/page.tsx)).

The types are kept under their own namespace, `approvals`, so they never meet another set of step types on the same page. Their shapes are named `custom:approvals/request` and so on, a flow is a document whose `kind` is `custom:workflow/approvals`, and the two rules the types bring are named under that kind.

Lines carry a type. A `request` goes into the steps that work on one, a `decision` and a budget `check` go into the join, and the record takes a decision or a request. A line from the budget check into the record is refused while it is being drawn, and the editor shows why in the types' words:

> in on Record does not take what result gives.

## In the editor

The page gives the editor the kind, `stepTypes.kind`, which brings the steps' shapes, runs the two rules over the flow, and asks the connection rule about every line. The kind offers the eight step types in the tool rail after the general shapes, each with its icon and its name in the page's language. The element list and the inspector call each step by its type too, and the element list draws each step by its icon, with nothing mapped by the page. On a phone the rail's tools scroll, so every step stays in reach. The flow opens reading the way its words do. The request, the rule and the record stand along the top, and the line under the limit runs straight between them. The branches over the limit stand below, from the split to the join ([src/flow/sample.ts](src/flow/sample.ts)). The page lists what the rules find beside the element list, through `runStepRules`, so a problem names its step and choosing it selects that step. An unfinished flow says the route's under way leads nowhere, and a step added with no line into it says nothing reaches it.

The words come from the page: `labels` names the kind, the types and the ports, in English and in Arabic, and the Arabic refusals and findings are the registry's. An Arabic flow runs from the right, so its types are made with the direction `RL`.

## The run

[src/flow/handlers.ts](src/flow/handlers.ts) holds one handler per step type. A handler is given its step's settings and the values that reached it, and returns values by out port.

The approval returns nothing the first time, which holds its step. The page runs the flow with the registry's runner, `createRunner`, which shows a question for each held approval with Approve and Reject ([src/flow/runner.ts](src/flow/runner.ts)). The runner's `ask` gives the question and its answers:

<!-- check: excerpt src/flow/runner.ts -->
```ts
ask: (_doc, step) =>
  stepTypes.typeOf(step) === 'approve'
    ? {
        text: words.question(
          String(stepTypes.settingsOf(step).approver ?? ''),
          nameOf(step, step.id)
        ),
        answers: [
          { value: 'approved', label: words.approve },
          { value: 'rejected', label: words.reject },
        ],
      }
    : undefined,
```

The handler tells an answer from a first call by `answered`, never by the value's shape. Its settings are typed by the step type's, so `settings.approver` is a string with no cast:

<!-- check: excerpt src/flow/handlers.ts -->
```ts
approve: ({ answered, answer, resumed, settings, step }) => {
  if (!answered) {
    if (!resumed) say(step, { key: 'asked', detail: settings.approver });
    return;
  }
  say(step, { key: 'answered', detail: String(answer) });
  const decision: Decision = { approved: answer === 'approved' };
  return { decision };
},
```

An answer given while the run still goes on, as while the reminder waits on its timer, is taken by that run at once through `run.arrive`. The approval leaves with the decision, and the reminder finds the question answered and sends nothing. An answer given after the run has ended starts a new run from where it held: `run.resumeFrom()` puts each held step back as it was, so the join still holds the budget check that reached it, and the answer comes after them. The approval put back has `resumed` true and `answered` false, so it holds again without asking twice. The runner does both, so the page keeps no run of its own.

The join is the package's `whenAll`, which holds until every in with a line has a value. The reminder waits on its timer and reminds the approver only when the question has no answer yet.

Each event of a run becomes marks with `eventMarks`: a step running, held, done or failed, and a line flowing or passed. The page draws them with the package's marks in the palette's indigo, `runMarks('indigo')`, so a held step is dashed and a done one is drawn in a lighter line. The log says each step in words with its time.

Nothing is saved and nothing leaves the page. A run lives in the page until the page is closed.

## What it checks

`scripts/check.ts` builds the page and drives it in light and dark, English and Arabic, and at 390 wide. It adds a record step from the rail, tries the refused line and reads the reason drawn, draws the two lines that finish the flow, runs it, reads the held marks from the drawn outlines, answers the question once the run has ended and once while the reminder still waits, and reads that the result is recorded. It runs in Chrome, and in WebKit with `check:webkit`.
