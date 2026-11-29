---
'@drawsmith/core': minor
'@drawsmith/react': minor
'@drawsmith/export': minor
---

Adds shadows under nodes and frames, drawn the same in the viewer, the editor's canvas, an SVG string, the flat SVG, a PNG and Markdown.

Adds:

- `style.shadow` on a node and on a group: the name of one of the theme's shadows. Only the element's outline casts it, never its words, its icon or the lines inside its shape, and an element with no outline casts none. An edge takes none, and absent means none. `coerceDoc`, `validateDoc` and the JSON Schema hold its form (`SHADOW_RE`, `LIMITS.shadowNameLength`), `StylePatch.shadow` sets and clears it through `styleSelection`, and `useStyle` reads it for nodes and frames, with `shadows`, the names the theme draws, for a panel to offer.
- `Theme.shadows`, by name, with the type `Shadow` (`x`, `y`, `blur`, each up to 64): where a shadow falls and how blurred it is, the same in both modes. `ThemeColors.shadows` gives the colour each is cast in per mode, its strength as the colour's alpha, and a mode that leaves a name out takes the other mode's. The default theme has `low` and `high`. `createTheme` is the one way to change the numbers or add a name.
- The variable `--drawsmith-shadow-<name>` for each shadow, in `theme.css`, `themeCss` and `scopedThemeCss`, and in a standalone SVG for the shadows it uses. It is the one way to restyle a shadow's colour and strength on a page.
- `shadowLooks(theme)` and `shadowVariables(theme, mode, names?)` in `@drawsmith/core/svg`: the theme's shadows resolved, and their variables.
- `SceneItem.shadow` and the type `SceneShadow`: the theme's shadow as an item carries it. The builder draws it into the item, after any `transformScene`, as a group of copies of the item's outline first among its elements, with the class `drawsmith-shadow-copies` and `data-drawsmith-shadow-copies`, each copy moved by the shadow's offset, grown by a wider stroke and faded by `fill-opacity` and `stroke-opacity`. How many copies follows the blur, from three to eight, and one for a hard shadow, and their opacities are worked out for the fainter of the shadow's two colours. The group lets the pointer through and is not part of the item for measuring: `isShadowCopies` and `ownElements` in `@drawsmith/core/svg` tell it apart. A `transformScene` may add a shadow to an item that draws an element's body. `ScenePath` takes `fillOpacity` and `strokeOpacity`, and `SceneGroup` takes `pointerEvents` and `data-drawsmith-shadow-copies`.
- `data-drawsmith-shadow` on an item's group. No filter is written, so many shadowed nodes pan and zoom as plain ones do. A drawing that uses no shadow is written byte for byte as before.
- The note `shadow-not-drawn` in `MeasureNote.code`, one for each name the theme does not draw, saying what the theme lacks. It reaches `renderDiagram`'s warnings, the viewer's and the command line's problems as `shape-not-drawn` does.
- `embeddedCss` takes a fourth argument, the names of the shadows a drawing uses.
- `flattenSvg` reads the theme's shadow colours for an SVG that takes its colours from the page. A colour keeps its alpha, which each copy's own opacity multiplies in resvg as in a browser.

The view from far away draws no shadows: their copies are hidden from the first far level. The Mermaid writers leave `style.shadow` out and report it in the words every style property gets. The picture of a selection and the drawing's view box grow by a shadow's reach.

Changes: a document that held a field named `shadow` under `style` before this release had it kept under `meta.$drawsmith`. A kept value that is a valid name is now lifted back into `style.shadow`, as every field a later release learns is.
