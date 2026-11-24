---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/export': minor
---

Adds shadows under nodes and frames, drawn the same in the viewer, the editor's canvas, an SVG string, the flat SVG, a PNG and Markdown.

Adds:

- `style.shadow` on a node and on a group: the name of one of the theme's shadows. The whole element casts it, a label or an icon outside the outline included. An edge takes none, and absent means none. `coerceDoc`, `validateDoc` and the JSON Schema hold its form (`SHADOW_RE`, `LIMITS.shadowNameLength`), `StylePatch.shadow` sets and clears it through `styleSelection`, and `useStyle` reads it for nodes and frames, with `shadows`, the names the theme draws, for a panel to offer.
- `Theme.shadows`, by name, with the type `Shadow` (`x`, `y`, `blur`, each up to 64): where a shadow falls and how blurred it is, the same in both modes. `ThemeColors.shadows` gives the colour each is cast in per mode, its strength as the colour's alpha, and a mode that leaves a name out takes the other mode's. The default theme has `low` and `high`. `createTheme` is the one way to change the numbers or add a name.
- The variable `--drawsmith-shadow-<name>` for each shadow, in `theme.css`, `themeCss` and `scopedThemeCss`, and in a standalone SVG for the shadows it uses. It is the one way to restyle a shadow's colour and strength on a page.
- `shadowLooks(theme)` and `shadowVariables(theme, mode, names?)` in `@drawsmith/core/svg`: the theme's shadows resolved, and their variables.
- `SceneItem.shadow` and the type `SceneShadow`: the theme's shadow as an item carries it, with `room`, which the builder works out from what the item draws. A `transformScene` may add one to an item, and the builder gives it its room.
- `data-drawsmith-shadow` on an item's group, with a `filter` that points at a `<filter>` in a `<defs>` of the same `<svg>`. A drawing that uses no shadow is written byte for byte as before.
- `idPrefix` on `SceneItems` and `SceneSvg`: what the ids of the shadow filters start with. Absent, React makes one.
- The note `shadow-not-drawn` in `MeasureNote.code`, one for each name the theme does not draw, saying what the theme lacks. It reaches `renderDiagram`'s warnings, the viewer's and the command line's problems as `shape-not-drawn` does.
- `embeddedCss` takes a fourth argument, the names of the shadows a drawing uses.
- `flattenSvg` writes each `feDropShadow` as a blur, an offset, a flood and a merge, the filter primitives every strict renderer knows, and reads the theme's shadow colours for an SVG that takes its colours from the page. `checkFlatSvg` names a `feDropShadow` left in.

The view from far away draws no shadows: they are switched off from the first far level. The Mermaid writers leave `style.shadow` out and report it in the words every style property gets. The picture of a selection and the drawing's view box grow by a shadow's reach.

Changes: a document that held a field named `shadow` under `style` before this release had it kept under `meta.$drawsmith`. A kept value that is a valid name is now lifted back into `style.shadow`, as every field a later release learns is.
