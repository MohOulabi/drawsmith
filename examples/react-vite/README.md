# Drawsmith with Vite and React

The place to start. One page shows an order flow written as Mermaid text twice: drawn by `Diagram`, which people can zoom and move, and in a small editor with four buttons of its own, Add, Undo, Redo and Delete. Plain CSS, light or dark with the computer.

## The files

```
index.html         the page Vite serves
vite.config.ts     the port, and the two lines that keep the layout's worker working in development
src/main.tsx       loads the diagram's colours and font once, then the app
src/App.tsx        the Mermaid text, drawn by Diagram and read into a document for the editor
src/Editor.tsx     EditorRoot, a Canvas, and the buttons built from the editing hooks
src/styles.css     the page's own look
```

## Run it

From a clone of the repository, at its root:

```sh
bun install
bun run build                              # the example imports the packages' built files
bun run --cwd examples/react-vite dev      # http://localhost:3172
```

To start your own app from it, copy the folder and change each `workspace:*` version in `package.json` to the version you installed from npm. Or start from a new Vite app and follow [Show a diagram](https://github.com/MohOulabi/drawsmith/blob/main/site/content/docs/learn/show-a-diagram.mdx) and [Let people edit it](https://github.com/MohOulabi/drawsmith/blob/main/site/content/docs/learn/edit.mdx) in the docs, which build the same page step by step.
