---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

Mind maps look and edit the way mind-mapping tools do.

**Adds.**

- The theme's `mindmap` section (`MindmapTheme`): branches drawn as filled shapes that thin from the root outwards (`taper`, `branchWidth`, `branchStep`, `branchLeast`), leaves with no shape of their own written on a line (`underline`, `underlineWidth`, `underlinePadY`), first-level branches with no shape of their own as pills in their branch colour with text in its on-form (`pills`, `pillPadX`), the root bolder (`rootFontSize`, `rootFontWeight`, `rootStrokeWidth`), and the count a folded node shows (`count`, `countPad`). Each part can be turned off. A leaf is sized as any other topic, so it keeps its place when it takes a child.
- `NodeText.look` (`root` or `branch`), `NodeText.underline` and `NodeText.count`, and `NodeSize.underline`, which layout reads so a branch arrives at the near end of a leaf's line.
- The document fields `collapsed` on a node (in a tree document its descendants are not laid out or drawn, it shows how many it hides, and a line to a hidden node ends on it) and `oneSided` on a mind map (every branch on one side, as a logic chart). Both optional, absence meaning what it meant before; Mermaid cannot hold either and says so.
- The commands `addChild`, `addSibling`, `indent`, `outdent`, `moveSibling` (`MoveSiblingArgs`) and `moveUnder` (`MoveUnderArgs`), with `AddChildArgs` and `TreeNodeArgs`, in `@drawsmith/core/edit`: a tree edited by which node its lines start at and the order of those lines, refusing to make a cycle and leaving lines that are not branches alone. `moveUnder`, `indent` and `outdent` are governed by `connect`; their words are in `Labels.commands` and `Labels.steps`. `setCollapsed` also folds the selected nodes of a tree document. These are new commands, not a second way to do what `reorderElement` (paint order) or `addConnectedNode` (a node placed beside another by geometry) do: in a tree, order and parent are what matter and places are the layout's.
- `KeyBinding.diagram` and `KeyEventFields.diagram`: a binding for mind maps only. `DEFAULT_BINDINGS` gains a mind map's keys: Tab adds a child, Enter a sibling, Shift+Tab outdents, Alt with Up or Down moves among siblings, Space folds, and the arrows go to the parent, a child or a sibling. Tab stays unbound in every other diagram. In a mind map Escape then Tab leaves the canvas, which `Labels.mindMapKeys` says once when the canvas takes the keyboard. Typing in an empty mind map starts its first topic; Tab in an open text field saves it and adds a child.
- Dragging a topic of a mind map onto another moves it there with its branch (`moveUnder`), the target outlined and `Overlay.insert` showing where it lands, drawn as `drawsmith-insert`. Before, a drag on a mind map's topic changed nothing.
- The registry's editor offers the tree commands in its palette and in a topic's context menu, in English and Arabic (`moveEarlier`, `moveLater`).

**Changes.**

- Mermaid's bare mind map text now reads as a node with no shape, which a mind map draws in its own look, and a node with no shape is written back as bare text; before, both were `round`.
- `measure` keeps the text blocks it lays out with a deterministic measurer from one call to the next, so measuring a whole document again after one change lays out only what changed.
