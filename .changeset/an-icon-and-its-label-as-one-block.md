---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

An icon and its label are one block, a shape says what it draws, and a text element keeps a height it was given.

**Adds.**

- `NodeStyle.iconPlace` (`IconPlace`, `ICON_PLACES`: `above`, `before`, `after`): where a node's icon stands by its label. `before` and `after` follow the way the label is read.
- `ShapeDefinition.icon`: false when the shape draws no icon with its label. `text`, `lifeline`, `fragment` and the figures whose label is drawn under them say so, and a node of such a shape that names an icon is drawn without it.
- `shapeDraws(definition)` and `ShapeDraws` in the main entry: whether a shape draws a fill, an outline, a corner radius and an icon, read from its own definition. `useShapes` gives it as each shape's `draws`.
- `StylePatch` takes `iconColor`, `iconSize` and `iconPlace`, which `styleSelection` writes and `useStyle` reads. `elementStyle` leaves them out, as it leaves out alignment. `useStyleDefaults` gives `iconSize`.
- `iconBlock` (internal) is the size of an icon and its words together, which sizing and the scene both ask.

**Changed.**

- A node's icon is no longer drawn at the top of its box with the label at the bottom. The two are one block, `style.iconGap` apart, placed by `style.align` and `style.valign`, in the middle both ways by default. `style.valign` no longer defaults to `bottom` for a node with an icon. `style.iconGap` and the theme's `node.iconGap` now mean the room between the icon and the label, 6 by default, where they meant the room above the icon.
- A node with an icon and no label is sized to hold the icon.
- A node of shape `text` reads its `h`: it is as tall as its words, or as tall as `h` when that is more, and both alignments place its words in that room. Before, `h` was not read.
- `NodeIcon` gains `gap` and `place`. `NodeText.iconRoom` is 0 except for a node whose shape is `icon` and for an actor.
