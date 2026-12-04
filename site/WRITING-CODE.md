# Code on a docs page

How to show code on a page of this site. This file is for people writing
the docs. It is not a page of the site.

Every example a page shows is real files under `site/examples`, which the
site type-checks and runs. You never paste code into a page. You put it in
a file, mark what matters in the file itself, and the page shows the whole
file with those lines tinted, the rest out of the way, and your notes on
it.

## An example's files

A small example is one file, or a few, in `site/examples`, listed in
`site/examples/index.ts` under the name a page gives `<Example>`. The
files it imports from `site/examples` are shown after it on their own.

An example a reader builds in their own app is a folder named as the
example. Its files sit at the paths the reader has them at:

```
site/examples/autosave/
  app/diagram-editor.tsx
  app/page.tsx
  app/layout.tsx
  lib/diagram-store.ts
  lib/checkout.drawsmith.json
```

Its entry says `folder: true` and lists every file in the folder, in the
order its tabs show them. The build stops if a file is in the folder and
not listed, or listed and not there.

```ts
autosave: {
  title: 'A document kept and saved by the page',
  live: true,
  folder: true,
  files: [
    { path: 'app/diagram-editor.tsx', tag: 'new' },
    { path: 'app/page.tsx', tag: 'changed' },
    { path: 'app/layout.tsx', tag: 'add' },
    { path: 'lib/diagram-store.ts', standIn: 'your database' },
    'lib/checkout.drawsmith.json',
  ],
  runs: 'in the browser',
},
```

- `tag: 'new'` is a file the reader makes, `'changed'` one they have and
  change, `'add'` one they have and add the marked lines to. The tag is
  shown on the tab and in the file's head.
- `standIn: 'your database'` is a file that is there so the example runs,
  which the reader replaces. It is tagged "stand-in", says "Replace it
  with your database" under its name, and is always the last tab.
- The live preview runs the component `site/examples/live.tsx` loads for
  the name, such as `./autosave/app/diagram-editor`. Pages, layouts and
  server files are type-checked and shown, not run.

Inside a folder, import the example's own files by relative path
(`'../lib/diagram-store'`). The `@/` alias means the copied editor
(`@/components/editor/...`) here, as it does in a reader's app that has
copied it, so an import of the example's own file through `@/` fails the
type check. A folder may hold `app/layout.tsx` with `<html>` in it, and
any number of examples may each have an `app/page.tsx`.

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
