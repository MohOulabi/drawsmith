---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

A node's link is now in every output that can hold one, and a node, an edge and a group can be drawn below full opacity.

**Adds.**

- `style.opacity` on nodes, edges and groups: a share from 0 to 1, absent meaning 1, and 0 meaning not seen. It is read by `coerceDoc`, held by the strict schema and the JSON Schema, and carried by `styleSelection`, `elementStyle`, copying a style and `useStyle` (`StylePatch.opacity`). A node is faded as one picture, so its outline does not show through its fill. On an edge the line, its heads and the words of its labels fade while each label's backing stays whole. On a group the frame and the words of its title fade, and what the frame holds does not. A backing or a hollow arrowhead over a faded frame, band or backdrop takes the colour seen there. The Mermaid writers say it was left out, as `The style property "opacity"`.
- `SceneItem.href` and `SceneItem.opacity`, and `opacity` on every scene record (`ScenePath`, `SceneLine`, `SceneText`, `SceneGroup`). The builder puts a node's `link` on the node's own item and an element's opacity on each of its items and nowhere else; a record's opacity is for a part that differs from the rest of its item.
- `renderSvg`, `ServerDiagram`, `StaticDiagram`, `SceneSvg`, the flat SVG, the Markdown plugins and the command line's SVG now write a node's link as an `<a href>` round the node, which only `<Diagram>` drew before. A link `isUsableLink` refuses is never written, also for a scene built by hand or changed by `transformScene`. A PNG holds no link, and nothing is reported for it.
- `SceneItemsProps.withLinks` (and so `SceneSvgProps`): `false` draws the same picture with nothing to follow. The canvas uses it, since an editor never follows a link.

**Removes.**

- `SceneItemsProps.links`. The link is read from the scene item, so a view of a host's own passes nothing: one way to give a link, the document's.

**Changes.**

- A new item fades in to its own opacity in the viewer and after a tidy in the editor, where the fade used to end at 1.
- `renderSvg`, the drawing from far away and `selectionScene` now leave out a scene record of a type they do not know, where the first threw, the second read it as a group and the third measured it as text.
