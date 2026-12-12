# Diagram kinds of your own

Three diagram kinds written outside the library, the way you would write one for your own app. Each is a plain object made with `defineKind`, shown on a page of its own with no framework, and imports only the published entries.

- **A timeline** ([src/timeline.ts](src/timeline.ts)). Events stand in a row, each joined to the next, and a milestone is drawn as a diamond. Drag an event to another turn or move it with the arrow keys. Enter or the plus after the last event adds one. The timeline reads and writes a small text of its own.
- **A conversation** ([src/chat.ts](src/chat.ts)). People stand in columns and messages run across in time order. It has a layout, lines and a shape of its own, so nothing in it is the library's sequence diagram.
- **A call flow** ([src/call-flow.ts](src/call-flow.ts)). The library's sequence diagram made a kind of your own. It keeps the sequence layout and changes three things: the word of one menu row, a command with its own key (Mod+E answers the selected message), and the handle at the end of a lifeline.

[src/kinds.test.ts](src/kinds.test.ts) checks all three with `testKind` from `@drawsmith/core/kind-kit/test`, with no browser: every move, key, menu row and handle, and the text read back.

## Run it

From a clone of the repository, at its root:

```sh
bun install
bun run build                          # the example imports the packages' built files
bun run --cwd examples/kinds dev       # http://localhost:3156
bun run --cwd examples/kinds test      # the kinds checked with no browser
bun run --cwd examples/kinds check     # the tests, then each page in headless Chrome
```

To start your own app from it, copy the folder and change each `workspace:*` version in `package.json` to the version you installed from npm.

## The files

```
src/
  timeline.ts         the timeline kind
  chat.ts             the conversation kind, with its layout, lines and shape
  call-flow.ts        the call flow, made from the library's sequence kind
  *-page.ts           one page for each kind
  page.ts, page.css   what the three pages share
  kinds.test.ts       the kinds checked with no browser
scripts/              the browser checks of the pages
```
