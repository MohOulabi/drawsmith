---
'@drawsmith/core': minor
'@drawsmith/cli': minor
---

Adds the `icon-not-drawn` warning. A node that names an icon no icon set draws, because no set was given, none has the name or its glyph cannot be drawn, was drawn without one and nothing said why. `measure` now gives one note for each such icon name, with the nodes that use it, and it reaches `renderDiagram`'s warnings, the viewer, the editing session and the command line's problems as `font-not-measured` does. A sequence diagram's actor is not reported, since it has a figure of its own. `drawsmith render` and `drawsmith layout` now draw with the built-in icons of `@drawsmith/icons`, as they measure with the bundled fonts, and `icons` given to `run` from code replaces them.
