---
'@drawsmith/react': minor
---

Fitting the whole diagram is one of the session's own actions, and the names of the host actions the default keys bind are constants.

**Adds.**

- `{ type: 'fit' }` in `EditorAction`: a key bound to it shows the whole diagram, gliding, as the viewport's `fit` does. It sits beside `fitSelection`, so a host that binds a key to fitting no longer listens for a host action of its own; the design system's draw.io keys bind Shift+Mod+H to it.
- `COMMAND_PALETTE_ACTION` (`'commandPalette'`) and `FIND_ACTION` (`'find'`) in `@drawsmith/react/edit`: the host actions `DEFAULT_BINDINGS` binds to Mod+K and Mod+F, for a host to listen for with `useKeyAction` and read the keys of with `Keymap.actionShortcut` by name rather than by a copy of the string.
