---
'@drawsmith/cli': minor
---

The command line reads files of pages (`.drawsmith`, or a `.json` file that holds one). `render` writes a picture for each page, named after the input and the page (`flow.Overview.svg`), or with `--to pdf` one PDF of every page, its links between pages jumping inside it and the page names as bookmarks. `--page` picks one page of `render` and `convert` by its id, its name or its place. `convert` reads a draw.io file of several pages into a file of pages (`flow.drawsmith`), and writes a file of pages to draw.io whole or to Mermaid a text for each page. `check` checks every page and `layout` writes places into each page. Problems about a page name it, in the printed line and as `page` in the `--json` report, whose `reportVersion` stays 1.
