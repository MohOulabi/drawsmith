# Mind maps

A mind map is a tree of topics drawn round its central one. Drawsmith draws it the way mind-mapping tools do: each branch in its own colour, thick near the centre and thinning towards the leaves, first-level branches as filled pills, and leaf topics written on a line with no box. In the editor it is built and rearranged as a tree: Tab adds a subtopic, Enter a sibling, a topic dragged onto another moves there, and a branch folds away.

## From Mermaid

A Mermaid `mindmap` is read by indentation: a topic's parent is the nearest topic above it that is indented less.

```mermaid
mindmap
  root((Launch))
    Product
      Docs
      Playground
    Marketing
      Launch post
```

Bare text, as `Product` above, names no shape, so it is drawn in the mind map's own look. A topic in brackets keeps the shape the brackets name: `[square]`, `(rounded)`, `((circle))`, `{{hexagon}}`, `)cloud(`, and `))bang((` drawn as a speech bubble.

## From JSON

A mind map document is `kind: 'mindmap'`. Its lines run from parent to child, and the order of a node's lines in `edges` is the order of its children.

```json
{
  "version": 1,
  "kind": "mindmap",
  "nodes": [
    { "id": "root", "label": "Launch" },
    { "id": "product", "label": "Product" },
    { "id": "docs", "label": "Docs" },
    { "id": "marketing", "label": "Marketing" }
  ],
  "edges": [
    { "id": "e1", "from": "root", "to": "product", "toHead": "none" },
    { "id": "e2", "from": "product", "to": "docs", "toHead": "none" },
    { "id": "e3", "from": "root", "to": "marketing", "toHead": "none" }
  ]
}
```

A document with `layout: 'radial'` is drawn the same way whatever its `kind`.

## The look

Every part of the look is the default for a mind map and comes from the theme's `mindmap` section, so each can be changed or turned off.

- **Branches that thin towards the leaves.** A line of the tree is a filled shape in its branch's colour, `branchWidth` wide where it leaves the root and `branchStep` of that at each level out, down to `branchLeast`. A line that sets its own `strokeWidth`, a dash, an arrowhead or a routing other than `curved`, and every line that is not a branch of the tree (a second parent, a cycle), is drawn as a plain line.
- **Leaves on a line.** A topic with no children and no shape of its own is its text on a line along the bottom of its box, as wide as the branch arriving at its near end. It is sized as any other topic, so it keeps its place when it takes a child.
- **First-level branches as pills.** A first-level topic with no shape of its own is a pill filled with its branch's colour, its text in that colour's on-form, `--drawsmith-<key>-on`.
- **The root.** The root's text is `rootFontSize` and `rootFontWeight`, and its outline `rootStrokeWidth`, unless its style says otherwise; with no shape of its own it is a rounded box.
- Any other topic with no shape of its own is a rounded box in its branch's tint.

A branch takes its first-level topic's colour, or the next of the palette in turn. A topic or a line that names a colour keeps it.

```ts
import { createTheme } from '@drawsmith/core/svg';

const plain = createTheme({
  mindmap: { taper: false, underline: false, pills: false },
});
```

## One side, and downwards

`oneSided: true` grows every branch to the right of the root (to the left with `direction: 'RL'`), as a logic chart does, with the branches in one column.

```json
{ "version": 1, "kind": "mindmap", "oneSided": true, "nodes": [], "edges": [] }
```

`layout: 'tree'` draws the map downwards as a tree, with the lines from a parent sharing a trunk. Its topics keep their branch colours; the thinning branches, the pills and the leaves on a line are the radial layout's and are not drawn there, since a tree's lines share their stretches.

## Folding a branch

A node with `collapsed: true` hides what is under it: its descendants are not laid out or drawn, and it shows how many it hides beside its far side. A line from outside the branch to a hidden node ends on the folded node. Folding applies to documents drawn as trees, mind maps and documents laid out as trees; elsewhere `collapsed` on a node is kept and means nothing. Mermaid has no folding, so writing a folded map as Mermaid warns once and writes the whole tree.

## Editing the tree

These commands, in `@drawsmith/core/edit`, edit a mind map, or any document laid out as a tree, by the order of its lines. Each is one undo step, works on a store with no editor, and acts on the one selected node when it is given none.

| Command | What it does |
| --- | --- |
| `addChild` | Adds a node as the last child, with a line like the lines beside it, and selects it. In an empty map, adds the first topic. |
| `addSibling` | Adds a node just after the one given, under the same parent. A root's sibling is its child. |
| `indent` | Moves a node, with its branch, to the end of the children of the sibling before it. |
| `outdent` | Moves a node, with its branch, up a level, just after its parent. |
| `moveSibling` | Moves a node one place among its siblings, `dir: 'before'` or `'after'`; with the drawn `boxes` (which the editor gives), the sibling drawn above or below it. |
| `moveUnder` | Moves a node, with its branch, under another at a place among its children (`at`, last when absent). |
| `setCollapsed` | Folds the selected nodes that have children, or unfolds them. |

None of them makes a cycle or gives a node a second parent, and none of them changes a line that is not a branch of the tree. `moveUnder`, `indent` and `outdent` start a line at a new parent, so the `connect` switch governs them and `canConnect` is asked about the new line; adding and reordering are governed as adding and reordering are.

```ts
import { addChild, createDiagramStore, moveUnder } from '@drawsmith/core/edit';

const store = createDiagramStore({ doc: map });
store.select(['product']);
store.run(addChild, { node: { label: 'Pricing' } });
store.run(moveUnder, { id: 'marketing', under: 'product', at: 0 });
```

## Keys in the editor

In a mind map the editor takes these keys, from `DEFAULT_BINDINGS`, where they are bindings with `diagram: 'mindmap'`:

| Keys | What they do |
| --- | --- |
| Tab | Adds a child of the selected topic and opens its text. In an open text field, saves it and adds a child. |
| Enter | Adds a sibling after the selected topic and opens its text. In an open text field, saves it. |
| F2, or a double click | Edits the selected topic's text. Typing a character replaces it. |
| Shift+Tab | Moves the topic up a level. |
| Alt+Up, Alt+Down | Moves the topic among its siblings, up or down as drawn. |
| Space | Folds or unfolds the selected topic's branch. |
| Arrows | Selects the parent, a child or a sibling, as drawn: left and right follow the picture, in a map drawn right to left too. |
| Escape, then Tab | Leaves the canvas. |

Typing in an empty mind map starts its first topic. Because Tab is a mind map's own key, the canvas says once, when it first takes the keyboard, how to leave it. In every other diagram Tab is never bound, so the canvas is one tab stop.

## Dragging a topic

A topic dragged onto another moves there with its branch, as its last child. While it is dragged, the topic under the pointer is outlined and a line shows where it will land; dropped in the gap between two siblings, it goes between them. It is one undo step, Escape takes it back, and a finger drags as a mouse does. A topic dropped on its own branch, or on nothing, stays where it was.

## What it does not do

- Places are the layout's: a topic cannot be dragged to a place of its own, and Tidy up has nothing to do.
- Lines that are not branches of the tree are drawn as plain curves and are left alone by the tree commands.
- Mermaid cannot hold folding or `oneSided`; writing either warns.
