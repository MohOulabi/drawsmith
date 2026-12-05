---
'@drawsmith/dom': minor
'@drawsmith/react': minor
---

Every distance, size and timing of the hand in the editor is one option, `feel`. Given nothing, the editor feels exactly as before.

**Adds.**

- `feel` on `createEditor`, `Canvas`, `EditorRoot` and the design system's `EditorShell` and `Editor`: a `FeelOptions`, a plain record in groups (`drag`, `touch`, `hover`, `connect`, `resize`, `rotate`, `bend`, `label`, `move`, `view`, `motion`, `cursors`), each group and each field optional, laid over `DEFAULT_FEEL`. Distances and sizes are screen pixels, times milliseconds. A number outside its sane range is brought into it and a value of the wrong type is ignored.
- `DEFAULT_FEEL`, the numbers the editor has always used, and the type `Feel`, every field filled in.
- `feel.connect.show`, a `ConnectPointsShown`: connection points under the pointer (`hover`), on the one selected node (`selected`), both (`hover-and-selected`, the default), or `never`.
- `feel.hover.outline` and `feel.hover.hint` turn off the outline under the pointer and the words beside a line's end or bend.
- `EditorSession.getFeel()` and `setFeel(feel)`: a changed feel reaches a running session in place, from the next press, and the sizes drawn and the view's limits change at once. `Canvas` and `EditorRoot` compare it by what it says, so it may be written in place.
- `Overlay.feel`: the feel the overlay was worked out with. The canvas draws resize handles, the rotate handle, bends, connection points and end handles at its sizes, so what is drawn and where a press finds it are set by one field and cannot disagree.
- `ViewportController.setOptions`, which the session uses to change the padding, zoom limits, drag threshold and glide of a running view, and the viewport's `glide` option.

**Changes.**

- The rotate handle is found within `feel.rotate.hit` (16, as before) rather than the resize handles' area, and a finger's reach into a resize handle's box is half of `feel.resize.hit` (8, as before) rather than a number of its own.

**Removes.**

- The session's exported constants that `DEFAULT_FEEL` now holds: `TOUCH_SLOP`, `LONG_PRESS_MS`, `TOUCH_HIT`, `DOUBLE_TAP_MS`, `DOUBLE_TAP_SLOP`, `HANDLE_SIZE`, `HANDLE_HIT`, `HANDLE_OFFSET`, `PORT_SIZE`, `PORT_HIT`, `PORT_OFFSET`, `BEND_HIT`, `ROTATE_OFFSET`, `ROTATE_OFFSET_TOUCH`, `ROTATE_CURSOR`, `LABEL_SNAP`, `OFF_LINE_LIMIT`, `LEAVE_MARGIN` and `TOUCH_LIFT` (internal), and the canvas's `DURATION`.
