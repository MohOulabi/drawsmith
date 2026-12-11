---
'@drawsmith/core': minor
'@drawsmith/export': minor
---

A monospace font ready to use. `@drawsmith/core/font-set/mono` exports `MONO_FONT_SET`, Cascadia Mono at weights 400, 500, 600 and 700 for text set in `mono`, measured from its own tables, Arabic included. Give it as `fontSet` to the viewer, the editor, `renderDiagram`, PNG, PDF or `drawsmith render --font-set`, and put `fontFaceCss(MONO_FONT_SET)` in the page. Nothing loads it unless you import it. PNG on a server now also reads a face's file given as a `file:` URL.
