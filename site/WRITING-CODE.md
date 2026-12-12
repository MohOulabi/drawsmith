# Code on a docs page

How to show code on a page of this site. This file is for people writing
the docs. It is not a page of the site.

Every example a page shows is real files under `site/examples`, which the
site type-checks and runs. You never paste code into a page. You put it in
a file, mark what matters in the file itself, and the page shows the whole
file with those lines tinted, the rest out of the way, and your notes on
it.

## An example's files

A small example is one file, or a few, in `site/examples`, listed under
the name a page gives `<Example>`. The files it imports from
`site/examples` are shown after it on their own.

Entries live in one file per part of the docs, so that people working on
different parts never edit the same file: `learn-guides.ts`,
`show-guides.ts`, `files-guides.ts`, `editor-guides.ts`, `kit-guides.ts`,
`layout-guides.ts` and `kind-guides.ts`, each with its `*-guides-live.tsx`
for the parts that run in the browser. `index.ts` spreads them in and
holds the type and the few entries several parts share, and `live.tsx`
does the same for the live parts.

### The default app is a React app made with Vite

An example a reader builds in their own app is a folder named as the
example, written as a React app made with Vite, with its files at the
paths a new Vite app has them at:

```
site/examples/autosave/
  src/App.tsx
  src/diagram-editor.tsx
  src/order-flow.json
  src/app/page.tsx        the same app in Next.js
  src/app/layout.tsx
```

- `src/App.tsx` is the lead: the component the page runs and the first
  tab. It and everything it imports work in any React app, so they hold
  no `next/*` import, no `process.env` or `import.meta.env`, and no
  import of Node. `src/App.tsx` starts with `'use client'` only when a
  Next.js entry of the example imports it, and its page says why. Every
  other file with hooks or handlers keeps the line at its top, so it is
  the same file in Next.js.
- Stylesheets are loaded only from `src/main.tsx`, never from `App` or the
  files it imports. The site never runs `src/main.tsx`, so what `App`
  needs is scoped under one class on its root. `src/main.tsx`,
  `index.html` and `vite.config.ts` are shown only where they differ from
  the ones on Show a diagram (`show-a-diagram`), which shows them whole.
- Data comes without `useEffect`: a JSON import, `defaultDoc`, handlers,
  or React's `use()` on a promise made outside render, inside `Suspense`.
- Saving is a `fetch` to the reader's own address. The server end is a
  function from a web `Request` to a `Response`, outside `src/` (such as
  `server/diagram.ts`), shown under its own heading.
- Its entry says `host: 'vite'`.

Next.js comes second. The same folder holds its files under `src/app/`,
where `page.tsx` and `layout.tsx` import `../App`, so the one folder runs
both ways and nothing is copied. They are a second entry,
`<name>-next`, with `host: 'next'` and `in: '<name>'`: code only, shown on
the page under a section headed In Next.js, and only on the pages
`NEXT_SECTION_PAGES` in `lib/hosts.ts` lists. Every other page leaves
Next.js to the one page on it. Server files shown under On a server are a
third entry with `host: 'server'` and `in: '<name>'`.

A page whose feature needs a server leads with a Next.js app and its
server files, and is one of `SERVER_LEADS` in `lib/hosts.ts`, with the
reason. Its client files in a Vite app come under In a Vite app.

A page says which apps its code is for in its front matter, the first
being the one it leads with, and its Markdown says so in its first line:

```yaml
hosts: [react, next]
```

`[react]` a Vite app, `[react, next]` with In Next.js, `[server, react]` a
server-led page with In a Vite app, `[server]` server or command line
code with no page. The site's check holds every page with `hosts` to the
lists, `scripts/check-vite-leads.ts` builds every `src/App.tsx` with Vite
outside Next.js, and `tsconfig.vite-leads.json` type-checks them with
Vite's types. `bun scripts/move-to-src.ts` from `site/` says which folder
examples still written for Next.js can be moved as they are, and
`bun scripts/move-to-src.ts <name>` moves one: its page to `src/App.tsx`,
the rest under `src/`, and every path the site names.

### Listing the files

Every folder example lists every file in the folder, in the order its
tabs show them. The files of the entries that share a folder are listed
by one of them each. The build stops if a file is in the folder and not
listed, listed twice, or listed and not there.

```ts
autosave: {
  title: 'A document kept and saved by the page',
  host: 'vite',
  live: true,
  folder: true,
  files: [
    { path: 'src/App.tsx', tag: 'changed' },
    { path: 'src/diagram-editor.tsx', tag: 'new' },
    'src/order-flow.json',
  ],
  runs: 'in the browser',
},
'autosave-next': {
  title: 'The same editor in Next.js',
  host: 'next',
  in: 'autosave',
  folder: true,
  files: [
    { path: 'src/app/page.tsx', tag: 'changed' },
    { path: 'src/app/layout.tsx', tag: 'add' },
  ],
  runs: 'on your server, then in the browser',
},
```

- `tag: 'new'` is a file the reader makes, `'changed'` one they have and
  change, `'add'` one they have and add the marked lines to. The tag is
  shown on the tab and in the file's head.
- `standIn: 'your database'` is a file that is there so the example runs,
  which the reader replaces. It is tagged "stand-in", says "Replace it
  with your database" under its name, and is always the last tab.
- The live preview runs the component the track's `*-guides-live.tsx`
  loads for the name, such as `./autosave/src/App`. Next.js pages,
  layouts and server files are type-checked and shown, not run.

Inside a folder, import the example's own files by relative path
(`'./diagram-editor'`). The `@/` alias means the copied editor
(`@/components/lineweight/...`) here, as it does in a reader's app that
has copied it, so an import of the example's own file through `@/` fails
the type check. Examples not yet moved keep the paths of a Next.js app
(`app/page.tsx`, `lib/`), and a folder of them may hold `app/layout.tsx`
with `<html>` in it.

## Marking lines

Notation is a comment at the end of a line, in any form the language has:
`// [!x]`, `/* [!x] */`, or `{/* [!x] */}` in JSX. A comment that holds
only notation goes from the code. A comment with words of its own keeps
them. A line that holds only such a comment goes too, and what it says is
about the next line, which is the way to put a long note on a long line.

| Notation | What it does |
| --- | --- |
| `[!code highlight]` | Tints this line. `[!code highlight:3]` tints it and the next two |
| `[!mark save]` | Tints this line and names it `save`, for `<Lines>`. `[!mark save:9]` covers it and the next eight |
| `[!note Some words.]` | A note on this line, numbered in order |
| `[!code ++]`, `[!code --]` | This line is added, or taken away |

The count after a colon is lines, never a line number, so lines added
above a mark do not move it. Lines are tinted, never dimmed. A note is
plain prose held to the docs' rules, without square brackets.

Notation the site cannot place stops the build: notation outside a
comment, a count running past the end of the file, a note with no words,
or any other `[!code ...]`.

## What the reader sees

- Every file whole, in its tab, with the marked lines tinted.
- When a file marks lines and its imports are not among them, its run of
  three imports or more at the top folds to one line, "5 imports", which
  a click or Enter opens. Nothing else ever folds. Mark an import to keep
  the run open.
- Each note as a small number on its line, which opens the note by click,
  tap or Enter. Escape closes it. The same notes are listed under the
  block as "In this code", with their lines. Choosing one tints its line.
- Names imported from a `@drawsmith/*` entry, and the props written on
  such a component, link to their reference entries with a dotted
  underline. The links are left out of the tab order, so the block is one
  stop. They are listed under the block for the keyboard.
- Copy copies the whole file as the reader writes it, with no notation.
- With no script and in print, every file is shown one after another
  under its name, with the imports open and the notes listed.

## Pointing a step at lines

In the prose, point at a mark with `<Lines>`:

```mdx
The page saves half a second after the last change, in <Lines example='autosave' file='app/diagram-editor.tsx' mark='save' />.
```

It reads as "`app/diagram-editor.tsx`, the marked lines 17 to 25", with
the numbers worked out from the file when the site is built. Pressing it
opens that file's tab in the example and brings the lines into view inside
the code box. The page itself does not move. `file` is the name the tab
shows. The build and the site's check stop if the example, the file or the
mark is not there.

## Fences

A bare fence gets the same look, Copy and name links. On a page written
in this pattern, listed in `CODE_RULE_PAGES` in `scripts/check-docs.ts`,
a fence may hold only:

- a shell command (`sh`, `bash`, `npm`, `console`),
- a single config key added to a file the reader has, three lines at most,
- a type shape of five lines or fewer,
- a Mermaid or Drawsmith diagram the page draws.

Anything else is an example's file. `<Source>` with `from` and `to`,
which shows a piece cut from a file, is not used there either. A page
that is written again in this pattern joins that list.

## One full example

`site/examples/autosave/app/diagram-editor.tsx`:

```tsx
'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useEffect, useState } from 'react';
import checkout from '../lib/checkout.drawsmith.json';
import { loadDiagram, saveDiagram } from '../lib/diagram-store';

export function DiagramEditor() {
  const [doc, setDoc] = useState<unknown>(checkout);
  const [saved, setSaved] = useState('');
  // [!note After the first render, so the page's HTML and the browser's first drawing agree.]
  useEffect(() => {
    void loadDiagram().then(found => found && setDoc(found));
  }, []);
  // [!mark save:9] [!note Each change clears the save that was waiting, so only the last one is written, half a second after it.]
  useEffect(() => {
    ...
  }, [doc]);
  ...
}
```

The page, `content/docs/guides/save-and-load.mdx`:

```mdx
<Example name='autosave' />

The page saves half a second after the last change, in <Lines example='autosave' file='app/diagram-editor.tsx' mark='save' />.
```

The reader sees the editor running, then five tabs. The first opens on
`app/diagram-editor.tsx` with its imports folded to "5 imports", the save
effect tinted with marker 2 on its first line, marker 1 on the load, and
under the block "In this code" with both notes. The sentence's pointer
opens that tab and shows the tinted lines.
