# Spindle, a workflow automation app

Spindle is a small automation product built on Drawsmith. You draw a workflow from steps such as a webhook, an HTTP request, a condition and an approval. Then you press Run and watch every step land in the run log.

It shows what a workflow library is for when the app around it has its own look:

- **Step cards of your own.** Each step is drawn by the app through `renderNode`. A card has an icon, a name, a one line summary of its settings and a status chip while it runs.
- **Step types under your own name.** The nine types live under `custom:workflow/automations`. Each has its own settings, inputs and outputs.
- **Lines that are refused with a reason.** A step that sends a message cannot feed a step that needs data. Drag one onto the other and the canvas says why and what to put between them.
- **A settings panel.** Select a step to change its settings, or set it to fail in test runs.
- **Runs that take real time.** The stand in handlers wait as real calls would. An HTTP step retries, an approval waits for you, and a failed step stops the steps after it.
- **A run log.** It has one row per step run, with its status, start time, a bar for how long it took, and its tries. Open a row to see its input and output as JSON, its error, and Approve and Reject for a step that waits. Pick a row to find its step on the canvas, and select a step to light its rows. Past runs stay in a list, and Run as JSON gives you the whole run to copy.

Three workflows are ready to run: a new order, a failed payment follow-up and a weekly report.

## Run it

From the root of the repository:

```sh
bun install
bun run build                              # the example imports the packages' built files
bun run --cwd examples/automations dev     # http://localhost:3173
```

`bun run --cwd examples/automations test` runs the unit tests: the step types, their refusals and whole runs on a fake clock.

## Things to try

1. Press **Run** on New order. The order is over 1,000 EUR, so Finance review waits. Open its row and press **Approve**.
2. Select **Capture payment** and set it to **Fails once**. Run again and see two tries in its row.
3. Open **Weekly report**, set **Query sales** to **Fails**, and run it. The error and every try are in the log.
4. Select **Fetch order** and drag from the point under it onto **Email the receipt**. The line is refused with a reason.
5. Switch between past runs at the top of the log. The canvas shows each run's marks.

## How it is made

| File | What it holds |
| --- | --- |
| `src/flow/step-types.ts` | The step types with `defineSteps`: ports typed `data` or `message`, settings, summaries and the words of each refusal. |
| `src/flow/handlers.ts` | One handler per step type. They wait as real calls would, retry, fail on request and hold for a person. |
| `src/flow/stand-in-api.ts` | The made up API the HTTP steps call, so nothing leaves the page. |
| `src/flow/runs.ts` | A run session over `runWorkflow`. It folds the runner's events into log rows, keeps each step's input and output, and resumes a held approval with `resumeFrom`. |
| `src/flow/workflows.ts` | The three ready workflows as documents. |
| `src/ui/step-card.tsx` | The card each step is drawn as. |
| `src/ui/run-log.tsx` | The run log: summary, rows, past runs and the JSON dialog. |
| `src/ui/inspector.tsx` | The settings panel. |
| `src/ui/app.tsx` | The page: the bar, the canvas from `@drawsmith/react/edit`, the panel and the log. |
| `src/styles/app.css` | The look, in plain CSS with variables for light and dark. |

The canvas marks come from the library: `eventMarks` turns each run event into marks, and `useMarks` puts them on the steps.
