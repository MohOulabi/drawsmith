# A pipeline with no page

Two flows drawn as steps of `@drawsmith/workflow` and run in Node, with no page and no browser. A server could run them the same way and send the events to a page that shows them as marks.

- **A data pipeline** ([src/pipeline.ts](src/pipeline.ts)). A source reads rows, a filter keeps some, a split sends rows two ways, a join waits for both of its sides, an aggregate counts rows into a table, and a sink takes rows or a table. Lines carry a type, `rows` or `table`, and an in takes only what it accepts, so a table can never be drawn into a filter. A rule of the example's own says every source names a path.
- **A chatbot's dialogue** ([src/chatbot.test.ts](src/chatbot.test.ts)). A greeting, messages, a question with one way out for each reply, and a hand-off to a person. A question holds the run until the person answers, and the next turn resumes it from that step with the reply.

## Run it

From a clone of the repository, at its root:

```sh
bun install
bun run build                                   # the example imports the packages' built files
bun run --cwd examples/pipeline test            # both flows checked and run
cd examples/pipeline && node scripts/run.ts     # the sample pipeline, one event a line
```

`scripts/run.ts` takes a pipeline saved as JSON too: `node scripts/run.ts my-pipeline.json`. It prints each event as one line of JSON and what reached each sink. It exits 0 when the run completes, 1 when the pipeline breaks a rule or a step fails, and 2 when the file cannot be read. It needs a Node that runs TypeScript without a flag, such as Node 22.20.

To start your own project from it, copy the folder and change each `workspace:*` version in `package.json` to the version you installed from npm.
