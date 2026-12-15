# Examples

Apps that show Drawsmith at work. Each one is small enough to read in one sitting and can be copied as the start of your own.

| Example | What it shows | Port |
| --- | --- | --- |
| [react-vite](react-vite) | The place to start. A Vite and React page with a diagram from Mermaid text and a small editor of its own beside it. | 3172 |
| [next-app](next-app) | Diagrams in a Next.js App Router app: drawn on the server, in the browser and with no script, with PNG and PDF routes. | 3143 |
| [workflow](workflow) | A small workflow builder. Steps are cards, lines join them, and Run walks the drawing. | 3145 |
| [approvals](approvals) | An approval flow that waits for a person, runs steps side by side and joins them again. | 3158 |
| [automations](automations) | A workflow automation app with its own look, where every run lands in a log you can open step by step. | 3173 |
| [pipeline](pipeline) | A data pipeline and a chatbot's dialogue drawn as steps and run in Node with no page. | none |
| [kinds](kinds) | Three diagram kinds written outside the library: a timeline, a conversation and a call flow. | 3156 |
| [pulse](pulse) | A flowering mind map, a playable step sequencer, a metro map and a project timeline in plain TypeScript. | 3175 |
| [wall](wall) | Fifteen front end patterns drawn from one set of documents, as a poster in four looks and in the editor. | 3157 |
| [atlas](atlas) | A live map of a platform's services: health on every card, search, details, a blast radius and three views. | 3174 |
| [switchyard](switchyard) | A Git playground built with TanStack Router and UI SDK. Trace ancestry, preview a rebase, merge or cherry-pick, and export the graph. | 3176 |

## Run one

The examples use the packages from this repository. From a clone, at its root:

```sh
bun install
bun run build                            # the examples import the packages' built files
bun run --cwd examples/react-vite dev    # or any other example
```

## Start your own app from one

Copy the example's folder and change each `workspace:*` version in its `package.json` to the version you installed from npm. Then install with the package manager you use.
